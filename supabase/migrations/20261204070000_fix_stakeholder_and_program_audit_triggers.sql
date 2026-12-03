-- ============================================================================
-- Fix audit_stakeholder_contact_changes() to match actual public.audit_events schema
-- Migration: 20261204070000_fix_stakeholder_and_program_audit_triggers.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_stakeholder_contact_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text;
  v_record_id text;
  v_old jsonb;
  v_new jsonb;
  v_desc text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'stakeholder_contact.created';
    v_record_id := NEW.id::text;
    v_old := NULL;
    v_new := jsonb_build_object(
      'full_name', NEW.full_name,
      'organization', NEW.organization,
      'category', NEW.category
    );
    v_desc := 'Menambahkan kontak stakeholder: ' || NEW.full_name;
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'stakeholder_contact.updated';
    v_record_id := NEW.id::text;
    v_old := jsonb_build_object(
      'full_name', OLD.full_name,
      'organization', OLD.organization,
      'category', OLD.category
    );
    v_new := jsonb_build_object(
      'full_name', NEW.full_name,
      'organization', NEW.organization,
      'category', NEW.category
    );
    v_desc := 'Memperbarui kontak stakeholder: ' || NEW.full_name;
  ELSE
    v_action := 'stakeholder_contact.deleted';
    v_record_id := OLD.id::text;
    v_old := jsonb_build_object(
      'full_name', OLD.full_name,
      'organization', OLD.organization,
      'category', OLD.category
    );
    v_new := NULL;
    v_desc := 'Menghapus kontak stakeholder: ' || OLD.full_name;
  END IF;

  IF to_regclass('public.audit_events') IS NOT NULL THEN
    INSERT INTO public.audit_events (
      actor_id,
      actor_email,
      actor_authority,
      action,
      table_name,
      record_id,
      old_values,
      new_values,
      description
    ) VALUES (
      auth.uid(),
      NULL,
      'workspace',
      v_action,
      'stakeholder_contacts',
      v_record_id,
      v_old,
      v_new,
      v_desc
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;
