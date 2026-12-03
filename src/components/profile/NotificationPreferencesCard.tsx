import React, { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  AlertTriangle,
  Laptop,
  Smartphone,
  TabletSmartphone,
  Trash2,
  Loader2,
  Send,
  Share,
  PlusSquare,
  Power,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import {
  detectPushCapabilities,
  enableDevicePushNotifications,
  getCurrentBrowserPushSubscription,
  unsubscribeBrowserPushOnly,
} from '@/lib/webPush'
import {
  deletePushSubscription,
  fetchMyNotificationPreferences,
  fetchMyPushSubscriptions,
  NOTIFICATION_CATEGORY_META,
  sendTestDevicePushNotification,
  setPushSubscriptionActive,
  updateMyNotificationPreferences,
} from '@/services/notificationsApi'
import type { NotificationCategory, PushSubscriptionRecord } from '@/types/database'

const CATEGORY_KEYS: Array<{
  category: NotificationCategory
  prefField:
    | 'category_agenda'
    | 'category_announcement'
    | 'category_task'
    | 'category_approval'
    | 'category_workspace'
}> = [
  { category: 'agenda', prefField: 'category_agenda' },
  { category: 'announcement', prefField: 'category_announcement' },
  { category: 'task', prefField: 'category_task' },
  { category: 'approval', prefField: 'category_approval' },
  { category: 'workspace', prefField: 'category_workspace' },
]

function getPlatformIcon(platform: PushSubscriptionRecord['platform']) {
  if (platform === 'android') return Smartphone
  if (platform === 'ios') return TabletSmartphone
  return Laptop
}

export const NotificationPreferencesCard: React.FC = () => {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [capabilities, setCapabilities] = useState(() => detectPushCapabilities())
  const [currentEndpoint, setCurrentEndpoint] = useState<string | null>(null)
  const [isSubscribing, setIsSubscribing] = useState(false)
  const [activationError, setActivationError] = useState<string | null>(null)

  const refreshBrowserState = async () => {
    setCapabilities(detectPushCapabilities())
    const sub = await getCurrentBrowserPushSubscription()
    setCurrentEndpoint(sub?.endpoint ?? null)
  }

  useEffect(() => {
    void refreshBrowserState()
  }, [])

  const {
    data: preferences,
    isLoading: isLoadingPrefs,
    isError: isPrefsError,
  } = useQuery({
    queryKey: ['workspace', 'notification-preferences'],
    queryFn: fetchMyNotificationPreferences,
    staleTime: 30_000,
  })

  const {
    data: subscriptions = [],
    isLoading: isLoadingSubs,
  } = useQuery({
    queryKey: ['workspace', 'push-subscriptions'],
    queryFn: fetchMyPushSubscriptions,
    staleTime: 30_000,
  })

  const updatePrefMutation = useMutation({
    mutationFn: updateMyNotificationPreferences,
    onSuccess: (updated) => {
      queryClient.setQueryData(['workspace', 'notification-preferences'], updated)
      toast({
        variant: 'success',
        title: 'Pengaturan Notifikasi Disimpan',
      })
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Gagal Menyimpan Preferensi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan sistem.',
      })
    },
  })

  const testPushMutation = useMutation({
    mutationFn: sendTestDevicePushNotification,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['workspace', 'notifications'] })
      queryClient.invalidateQueries({ queryKey: ['workspace', 'push-subscriptions'] })
      if (!res.configured) {
        toast({
          variant: 'warning',
          title: 'VAPID Server Belum Dikonfigurasi',
          description: res.message,
        })
      } else if (res.sent > 0) {
        toast({
          variant: 'success',
          title: 'Notifikasi Uji Terkirim',
          description: `Berhasil dikirim ke ${res.sent} perangkat aktif Anda.`,
        })
      } else {
        toast({
          variant: 'warning',
          title: 'Belum Terkirim ke Perangkat',
          description: res.errors?.[0] || res.message || 'Pastikan ada perangkat aktif yang terdaftar.',
        })
      }
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Gagal Mengirim Notifikasi Uji',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
      })
    },
  })

  const toggleSubMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      setPushSubscriptionActive(id, active),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace', 'push-subscriptions'] })
      toast({ variant: 'success', title: 'Status perangkat diperbarui' })
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Gagal Memperbarui Perangkat',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
      })
    },
  })

  const deleteSubMutation = useMutation({
    mutationFn: async (sub: PushSubscriptionRecord) => {
      if (currentEndpoint && sub.endpoint === currentEndpoint) {
        await unsubscribeBrowserPushOnly().catch(() => null)
      }
      await deletePushSubscription(sub.id)
    },
    onSuccess: async () => {
      await refreshBrowserState()
      queryClient.invalidateQueries({ queryKey: ['workspace', 'push-subscriptions'] })
      toast({ variant: 'success', title: 'Perangkat dihapus dari daftar notifikasi' })
    },
    onError: (err) => {
      toast({
        variant: 'error',
        title: 'Gagal Menghapus Perangkat',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan.',
      })
    },
  })

  const handleActivateThisDevice = async () => {
    setIsSubscribing(true)
    setActivationError(null)
    try {
      await enableDevicePushNotifications()
      await refreshBrowserState()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['workspace', 'notification-preferences'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace', 'push-subscriptions'] }),
      ])
      toast({
        variant: 'success',
        title: 'Notifikasi Perangkat Aktif',
        description: 'Perangkat ini telah terdaftar untuk menerima push notification KKN SPACE.',
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Periksa izin browser Anda.'
      setActivationError(message)
      toast({
        variant: 'error',
        title: 'Tidak Dapat Mengaktifkan Notifikasi',
        description: message,
      })
    } finally {
      setIsSubscribing(false)
    }
  }

  const handleToggleGlobalPush = async () => {
    if (!preferences) return
    const nextValue = !preferences.push_enabled
    await updatePrefMutation.mutateAsync({ push_enabled: nextValue })
  }

  const currentDeviceRecord = currentEndpoint
    ? subscriptions.find((s) => s.endpoint === currentEndpoint) ?? null
    : null
  const isThisDeviceActive = Boolean(currentDeviceRecord?.is_active && preferences?.push_enabled)

  return (
    <Card id="notifications" className="border-warm-300 bg-white shadow-xs">
      <CardHeader className="pb-4 border-b border-warm-200">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-sage-700" />
            <CardTitle className="text-base font-serif">
              Notifikasi Perangkat &amp; Preferensi
            </CardTitle>
          </div>
          <Badge
            variant={isThisDeviceActive ? 'success' : 'secondary'}
            className="text-[11px] gap-1"
          >
            {isThisDeviceActive ? (
              <>
                <BellRing className="h-3 w-3" />
                <span>Perangkat Ini Aktif</span>
              </>
            ) : (
              <>
                <BellOff className="h-3 w-3" />
                <span>Belum Aktif di Perangkat Ini</span>
              </>
            )}
          </Badge>
        </div>
        <CardDescription className="text-xs mt-1">
          Terima pemberitahuan agenda, pengumuman, tugas, dan permintaan review langsung di perangkat Anda melalui Web Push / PWA.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-6 space-y-6 text-xs">
        {/* iOS Add to Home Screen Guide */}
        {capabilities.requiresIosHomeScreenInstall && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 space-y-2.5 text-amber-950">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-xs">
                  Khusus iPhone / iPad: Tambahkan ke Layar Utama Terlebih Dahulu
                </p>
                <p className="text-[11px] leading-relaxed text-amber-900">
                  Safari di iOS hanya mengizinkan Web Push Notification ketika aplikasi dijalankan sebagai PWA dari Layar Utama (Home Screen).
                </p>
              </div>
            </div>
            <ol className="list-decimal pl-5 space-y-1 text-[11px] text-amber-900">
              <li className="flex items-center gap-1.5">
                <span>1. Ketuk ikon</span>
                <Share className="h-3.5 w-3.5 inline text-amber-800" />
                <strong>Bagikan (Share)</strong> di bilah bawah Safari.
              </li>
              <li className="flex items-center gap-1.5">
                <span>2. Pilih</span>
                <PlusSquare className="h-3.5 w-3.5 inline text-amber-800" />
                <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
              </li>
              <li>3. Buka ikon <strong>KKN SPACE</strong> dari Layar Utama, lalu kembali ke halaman ini untuk mengaktifkan notifikasi.</li>
            </ol>
          </div>
        )}

        {/* Unsupported / Permission Denied Warning */}
        {!capabilities.requiresIosHomeScreenInstall && !capabilities.supported && (
          <div className="rounded-xl border border-warm-300 bg-warm-50 p-4 flex items-start gap-2.5 text-charcoal">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Web Push Tidak Tersedia di Browser Ini</p>
              <p className="text-[11px] text-charcoal-muted leading-relaxed">
                {capabilities.reason || 'Gunakan browser modern melalui HTTPS untuk mengaktifkan notifikasi perangkat.'}
              </p>
            </div>
          </div>
        )}

        {capabilities.permission === 'denied' && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-red-900">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Izin Notifikasi Diblokir oleh Browser</p>
              <p className="text-[11px] leading-relaxed">
                Ubah izin notifikasi situs ini menjadi &ldquo;Izinkan / Allow&rdquo; di pengaturan browser (ikon gembok di bilah alamat), lalu tekan tombol aktivasi ulang.
              </p>
            </div>
          </div>
        )}

        {/* Activation Error Detail Banner */}
        {activationError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex items-start gap-2.5 text-red-900">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Aktivasi Notifikasi Perangkat Gagal</p>
              <p className="text-[11px] leading-relaxed break-words">{activationError}</p>
            </div>
          </div>
        )}

        {/* Primary Activation Controls */}
        <div className="rounded-xl border border-warm-200 bg-warm-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-charcoal">Notifikasi Push Perangkat</span>
              {preferences?.push_enabled ? (
                <Badge variant="success" className="text-[10px]">Aktif</Badge>
              ) : (
                <Badge variant="outline" className="text-[10px]">Nonaktif</Badge>
              )}
            </div>
            <p className="text-[11px] text-charcoal-muted leading-relaxed max-w-xl">
              {currentDeviceRecord
                ? `Perangkat saat ini terdaftar sebagai "${currentDeviceRecord.device_label || 'Perangkat Web'}".`
                : capabilities.supported
                  ? 'Klik tombol di samping untuk meminta izin browser dan mendaftarkan perangkat ini.'
                  : 'Aktivasi perangkat tidak tersedia pada mode browser saat ini. Ikuti panduan di atas untuk mengaktifkan.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {capabilities.supported && (
              <Button
                type="button"
                size="sm"
                disabled={isSubscribing}
                onClick={handleActivateThisDevice}
                className="bg-sage-700 hover:bg-sage-800 text-white text-xs gap-1.5"
              >
                {isSubscribing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BellRing className="h-3.5 w-3.5" />
                )}
                <span>
                  {currentDeviceRecord ? 'Daftarkan Ulang Perangkat' : 'Aktifkan Notifikasi Perangkat'}
                </span>
              </Button>
            )}

            {preferences && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={updatePrefMutation.isPending}
                onClick={handleToggleGlobalPush}
                className="text-xs gap-1.5"
              >
                <Power className="h-3.5 w-3.5" />
                <span>{preferences.push_enabled ? 'Matikan Push' : 'Hidupkan Push'}</span>
              </Button>
            )}

            {subscriptions.some((s) => s.is_active) && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={testPushMutation.isPending}
                onClick={() => testPushMutation.mutate()}
                className="text-xs gap-1.5 border-sage-300 text-sage-800 hover:bg-sage-50"
              >
                {testPushMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Kirim Uji Coba</span>
              </Button>
            )}
          </div>
        </div>

        {/* Category Preferences */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-charcoal text-xs uppercase tracking-wider">
              Kategori Pemberitahuan yang Diterima
            </h3>
            {updatePrefMutation.isPending && (
              <span className="text-[11px] text-sage-700 flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                Menyimpan...
              </span>
            )}
          </div>

          {isLoadingPrefs ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : isPrefsError || !preferences ? (
            <div className="p-3 rounded-lg border border-warm-200 bg-warm-50 text-charcoal-muted">
              Preferensi kategori notifikasi akan tersedia setelah migrasi database diterapkan.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {CATEGORY_KEYS.map(({ category, prefField }) => {
                const meta = NOTIFICATION_CATEGORY_META[category]
                const checked = Boolean(preferences[prefField])
                return (
                  <label
                    key={category}
                    className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                      checked
                        ? 'border-sage-300 bg-sage-50/40'
                        : 'border-warm-200 bg-white hover:bg-warm-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={updatePrefMutation.isPending}
                      onChange={(e) => {
                        updatePrefMutation.mutate({
                          [prefField]: e.target.checked,
                        })
                      }}
                      className="mt-0.5 h-4 w-4 rounded border-warm-300 text-sage-700 focus:ring-sage-600"
                    />
                    <div className="space-y-0.5">
                      <span className="font-semibold text-charcoal block">{meta.label}</span>
                      <span className="text-[11px] text-charcoal-muted leading-snug block">
                        {meta.description}
                      </span>
                    </div>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        {/* Registered Devices List */}
        <div className="space-y-3 pt-2 border-t border-warm-200">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-charcoal text-xs uppercase tracking-wider">
              Perangkat Terdaftar ({subscriptions.length})
            </h3>
            <span className="text-[11px] text-charcoal-muted">
              Satu akun dapat menghubungkan beberapa perangkat
            </span>
          </div>

          {isLoadingSubs ? (
            <Skeleton className="h-16 w-full" />
          ) : subscriptions.length === 0 ? (
            <div className="p-4 rounded-lg border border-dashed border-warm-300 bg-warm-50/50 text-center text-charcoal-muted">
              Belum ada perangkat terdaftar. Klik <strong>Aktifkan Notifikasi Perangkat</strong> di atas untuk mendaftarkan perangkat ini.
            </div>
          ) : (
            <div className="space-y-2">
              {subscriptions.map((sub) => {
                const Icon = getPlatformIcon(sub.platform)
                const isCurrent = Boolean(currentEndpoint && sub.endpoint === currentEndpoint)

                return (
                  <div
                    key={sub.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-warm-200 bg-white p-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sage-50 text-sage-800 border border-sage-200">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-charcoal truncate">
                            {sub.device_label || 'Perangkat Web'}
                          </span>
                          {isCurrent && (
                            <Badge variant="outline" className="text-[10px] border-sage-400 text-sage-800 bg-sage-50">
                              Perangkat Ini
                            </Badge>
                          )}
                          <Badge
                            variant={sub.is_active ? 'success' : 'secondary'}
                            className="text-[10px]"
                          >
                            {sub.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-charcoal-muted">
                          Didaftarkan: {new Date(sub.created_at).toLocaleDateString('id-ID')}
                          {sub.last_used_at && (
                            <> · Terakhir dikirim: {new Date(sub.last_used_at).toLocaleString('id-ID')}</>
                          )}
                        </p>
                        {sub.last_error && (
                          <p className="text-[10px] text-red-600 line-clamp-1">
                            Catatan pengiriman terakhir: {sub.last_error}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={toggleSubMutation.isPending}
                        onClick={() =>
                          toggleSubMutation.mutate({ id: sub.id, active: !sub.is_active })
                        }
                        className="h-7 px-2.5 text-[11px] gap-1"
                      >
                        {sub.is_active ? (
                          <>
                            <BellOff className="h-3 w-3" />
                            <span>Nonaktifkan</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                            <span>Aktifkan</span>
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deleteSubMutation.isPending}
                        onClick={() => deleteSubMutation.mutate(sub)}
                        className="h-7 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                        title="Hapus perangkat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
