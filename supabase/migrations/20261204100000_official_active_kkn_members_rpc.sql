-- Official active KKN members RPC for documentation & PIC selectors
-- Joins kkn_team_directory (official roster) with active memberships & active profiles
-- so non-official test/admin accounts in memberships are excluded relationally.

CREATE OR REPLACE FUNCTION public.get_official_kkn_members()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  email text,
  phone text,
  avatar_file_id uuid,
  role text,
  division text,
  status text,
  joined_at timestamptz,
  is_super_admin boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id AS user_id,
    COALESCE(NULLIF(trim(td.full_name), ''), p.full_name) AS full_name,
    u.email::text AS email,
    p.phone,
    p.avatar_file_id,
    m.role::text AS role,
    m.division,
    m.status::text AS status,
    m.joined_at,
    EXISTS (SELECT 1 FROM public.system_admins sa WHERE sa.user_id = p.id) AS is_super_admin
  FROM public.kkn_team_directory td
  JOIN public.memberships m ON m.user_id = td.linked_user_id
  JOIN public.profiles p ON p.id = m.user_id
  JOIN auth.users u ON u.id = m.user_id
  WHERE public.is_active_kkn_member(auth.uid())
    AND td.is_active = true
    AND td.linked_user_id IS NOT NULL
    AND m.status = 'active'
    AND p.is_active = true
  ORDER BY COALESCE(NULLIF(trim(td.full_name), ''), p.full_name) ASC;
$$;

REVOKE ALL ON FUNCTION public.get_official_kkn_members() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_official_kkn_members() TO authenticated;

NOTIFY pgrst, 'reload schema';
