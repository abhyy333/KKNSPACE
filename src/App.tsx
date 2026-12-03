import { RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from './router'
import { ErrorBoundary } from './components/ui/error-boundary'
import { AuthProvider } from './contexts/AuthContext'
import { ToastProvider } from './components/ui/toast'
import { I18nProvider } from './i18n'
import { SmoothScrollProvider } from './components/motion/SmoothScrollProvider'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2, // 2 minutes
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <I18nProvider>
            <AuthProvider>
              <SmoothScrollProvider>
                <RouterProvider router={router} />
              </SmoothScrollProvider>
            </AuthProvider>
          </I18nProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
