-- Sync public documentation RPCs with activity_documentations & activity_documentation_photos
-- Single Source of Truth: publication_status = 'published'
-- Never exposes internal-only fields (pic_user_id, involved_member_ids, created_by, internal notes).

CREATE OR REPLACE FUNCTION public.get_public_documentation_list(
  p_category text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 24,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  title text,
  caption text,
  category text,
  event_date date,
  location text,
  photographer text,
  description_long text,
  slug text,
  cover_file_id uuid,
  primary_file_id uuid,
  photo_count bigint,
  published_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH combined AS (
    SELECT
      ad.id,
      ad.title,
      COALESCE(NULLIF(trim(ad.short_description), ''), left(ad.description, 220)) AS caption,
      COALESCE(NULLIF(trim(ad.category), ''), ad.activity_type) AS category,
      ad.activity_date AS event_date,
      COALESCE(NULLIF(trim(ad.dusun_name), ''), ad.location_name) AS location,
      ad.photographer_name AS photographer,
      ad.description AS description_long,
      ad.slug,
      COALESCE(
        ad.cover_photo_id,
        (
          SELECT adp.file_id
          FROM public.activity_documentation_photos adp
          WHERE adp.activity_id = ad.id
          ORDER BY adp.is_cover DESC, adp.sort_order ASC
          LIMIT 1
        )
      ) AS cover_file_id,
      COALESCE(
        ad.cover_photo_id,
        (
          SELECT adp.file_id
          FROM public.activity_documentation_photos adp
          WHERE adp.activity_id = ad.id
          ORDER BY adp.is_cover DESC, adp.sort_order ASC
          LIMIT 1
        )
      ) AS primary_file_id,
      GREATEST(
        (SELECT COUNT(*) FROM public.activity_documentation_photos adp WHERE adp.activity_id = ad.id),
        CASE WHEN ad.cover_photo_id IS NOT NULL THEN 1 ELSE 0 END
      )::bigint AS photo_count,
      ad.published_at,
      ad.created_at
    FROM public.activity_documentations ad
    WHERE ad.publication_status = 'published'
      AND (
        p_category IS NULL
        OR COALESCE(NULLIF(trim(ad.category), ''), ad.activity_type) = p_category
      )
      AND (
        p_search IS NULL
        OR ad.title ILIKE '%' || p_search || '%'
        OR ad.short_description ILIKE '%' || p_search || '%'
        OR ad.description ILIKE '%' || p_search || '%'
        OR ad.location_name ILIKE '%' || p_search || '%'
        OR ad.dusun_name ILIKE '%' || p_search || '%'
      )

    UNION ALL

    SELECT
      ma.id,
      ma.title,
      ma.caption,
      ma.category,
      ma.event_date,
      ma.location,
      ma.photographer,
      ma.description_long,
      ma.slug,
      COALESCE(
        ma.cover_file_id,
        (SELECT dp.file_id FROM public.documentation_photos dp WHERE dp.asset_id = ma.id ORDER BY dp.sort_order ASC LIMIT 1),
        ma.file_id
      ) AS cover_file_id,
      ma.file_id AS primary_file_id,
      (
        (SELECT COUNT(*) FROM public.documentation_photos dp WHERE dp.asset_id = ma.id) + 1
      )::bigint AS photo_count,
      ma.published_at,
      ma.created_at
    FROM public.media_assets ma
    WHERE ma.publication_status = 'published'
      AND (p_category IS NULL OR ma.category = p_category)
      AND (
        p_search IS NULL
        OR ma.title ILIKE '%' || p_search || '%'
        OR ma.caption ILIKE '%' || p_search || '%'
        OR ma.location ILIKE '%' || p_search || '%'
      )
  )
  SELECT *
  FROM combined
  ORDER BY
    COALESCE(event_date, published_at::date, created_at::date) DESC,
    created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
$$;

CREATE OR REPLACE FUNCTION public.get_public_documentation_detail(
  p_asset_id uuid DEFAULT NULL,
  p_slug text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  title text,
  caption text,
  category text,
  event_date date,
  location text,
  photographer text,
  description_long text,
  slug text,
  cover_file_id uuid,
  primary_file_id uuid,
  photo_file_ids uuid[],
  photo_count bigint,
  published_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM (
    SELECT
      ad.id,
      ad.title,
      COALESCE(NULLIF(trim(ad.short_description), ''), left(ad.description, 220)) AS caption,
      COALESCE(NULLIF(trim(ad.category), ''), ad.activity_type) AS category,
      ad.activity_date AS event_date,
      COALESCE(NULLIF(trim(ad.dusun_name), ''), ad.location_name) AS location,
      ad.photographer_name AS photographer,
      ad.description AS description_long,
      ad.slug,
      COALESCE(
        ad.cover_photo_id,
        (
          SELECT adp.file_id
          FROM public.activity_documentation_photos adp
          WHERE adp.activity_id = ad.id
          ORDER BY adp.is_cover DESC, adp.sort_order ASC
          LIMIT 1
        )
      ) AS cover_file_id,
      COALESCE(
        ad.cover_photo_id,
        (
          SELECT adp.file_id
          FROM public.activity_documentation_photos adp
          WHERE adp.activity_id = ad.id
          ORDER BY adp.is_cover DESC, adp.sort_order ASC
          LIMIT 1
        )
      ) AS primary_file_id,
      ARRAY(
        SELECT file_id
        FROM (
          SELECT adp.file_id, MIN(adp.sort_order) AS sort_ord
          FROM public.activity_documentation_photos adp
          WHERE adp.activity_id = ad.id
          GROUP BY adp.file_id
          UNION
          SELECT ad.cover_photo_id AS file_id, -1 AS sort_ord
          WHERE ad.cover_photo_id IS NOT NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.activity_documentation_photos adp2
              WHERE adp2.activity_id = ad.id AND adp2.file_id = ad.cover_photo_id
            )
        ) x
        ORDER BY x.sort_ord ASC
        LIMIT 50
      ) AS photo_file_ids,
      GREATEST(
        (SELECT COUNT(DISTINCT adp.file_id) FROM public.activity_documentation_photos adp WHERE adp.activity_id = ad.id),
        CASE WHEN ad.cover_photo_id IS NOT NULL THEN 1 ELSE 0 END
      )::bigint AS photo_count,
      ad.published_at,
      ad.created_at
    FROM public.activity_documentations ad
    WHERE ad.publication_status = 'published'
      AND (
        (p_asset_id IS NOT NULL AND ad.id = p_asset_id)
        OR (p_slug IS NOT NULL AND ad.slug = p_slug)
      )

    UNION ALL

    SELECT
      ma.id,
      ma.title,
      ma.caption,
      ma.category,
      ma.event_date,
      ma.location,
      ma.photographer,
      ma.description_long,
      ma.slug,
      COALESCE(
        ma.cover_file_id,
        (SELECT dp.file_id FROM public.documentation_photos dp WHERE dp.asset_id = ma.id ORDER BY dp.sort_order ASC LIMIT 1),
        ma.file_id
      ) AS cover_file_id,
      ma.file_id AS primary_file_id,
      ARRAY(
        SELECT dp_all.file_id
        FROM (
          SELECT file_id, sort_order FROM public.documentation_photos WHERE asset_id = ma.id
          UNION ALL
          SELECT ma.file_id AS file_id, 999999 AS sort_order
        ) dp_all
        ORDER BY dp_all.sort_order
        LIMIT 50
      ) AS photo_file_ids,
      (
        (SELECT COUNT(*) FROM public.documentation_photos dp WHERE dp.asset_id = ma.id) + 1
      )::bigint AS photo_count,
      ma.published_at,
      ma.created_at
    FROM public.media_assets ma
    WHERE ma.publication_status = 'published'
      AND (
        (p_asset_id IS NOT NULL AND ma.id = p_asset_id)
        OR (p_slug IS NOT NULL AND ma.slug = p_slug)
      )
  ) combined
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_public_documentation_categories()
RETURNS TABLE (
  category text,
  item_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT cat AS category, COUNT(*)::bigint AS item_count
  FROM (
    SELECT COALESCE(NULLIF(trim(ad.category), ''), ad.activity_type) AS cat
    FROM public.activity_documentations ad
    WHERE ad.publication_status = 'published'
      AND COALESCE(NULLIF(trim(ad.category), ''), ad.activity_type) IS NOT NULL

    UNION ALL

    SELECT ma.category AS cat
    FROM public.media_assets ma
    WHERE ma.publication_status = 'published'
      AND ma.category IS NOT NULL
  ) all_cats
  GROUP BY cat
  ORDER BY item_count DESC, cat;
$$;

CREATE OR REPLACE FUNCTION public.get_public_documentation_count()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    (SELECT COUNT(*) FROM public.activity_documentations WHERE publication_status = 'published') +
    (SELECT COUNT(*) FROM public.media_assets WHERE publication_status = 'published')
  )::bigint;
$$;

REVOKE ALL ON FUNCTION public.get_public_documentation_list(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_documentation_list(text, text, integer, integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_documentation_detail(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_documentation_detail(uuid, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_documentation_categories() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_documentation_categories() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_documentation_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_documentation_count() TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
