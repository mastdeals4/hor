/*
  # Office Staff Role (`office_staff`) & Strict Backend Authorization

  1. Role Support & Helper Functions
     - Expands `user_profiles_role_check` to include `'office_staff'`.
     - Updates `public.is_erp_staff()` to return true ONLY for ERP operational/admin roles
       (`'admin'`, `'staff'`, `'accountant'`, `'user'`), explicitly EXCLUDING `'office_staff'`.
     - Adds `public.is_office_staff()`, `public.is_admin()`, and `public.is_b2c_customer(uuid)`.

  2. Privilege Escalation Protection (`user_profiles`)
     - Prevents non-admins from modifying `role`, `username`, `email`, or `id` via `BEFORE UPDATE` trigger.
     - Restricts `INSERT` on `user_profiles` to `is_admin()` (auth trigger / service role bypasses RLS).
     - Allows `is_admin()` to view and update all `user_profiles`.

  3. B2C-Only Client & Document Access for `office_staff`
     - `customers`: `office_staff` can SELECT, INSERT, UPDATE only where `category = 'B2C'`.
       Triggers enforce `category = 'B2C'` and lock financial fields (`opening_balance`,
       `balance`, `total_revenue`, `gstin`) for `office_staff`.
     - `customer_documents`, `crm_notes`, `crm_files`, `vastu_plans`, `product_recommendations`:
       `office_staff` can manage rows only when the parent customer is `'B2C'`.
     - `storage.objects` (`customer-files` bucket): `office_staff` can SELECT/INSERT/UPDATE/DELETE
       only under `documents/<b2c_customer_id>/...`.

  4. Calendar, Inquiries & Reminders for `office_staff`
     - `appointments`: `office_staff` can SELECT/INSERT/UPDATE/DELETE when `customer_id IS NULL`
       or `is_b2c_customer(customer_id)`.
     - `travel_plans`: `office_staff` can SELECT/INSERT/UPDATE/DELETE.
     - `inquiry_leads`: `office_staff` can SELECT and UPDATE.

  5. Lock Remaining Broad Financial/Operational Tables to `is_erp_staff()`
     - Tightens `sales_returns`, `sales_return_items`, `godown_transfers`,
       `godown_transfer_items`, `shipping_rates` writes, and `vastu_plans`.
*/

-- ─────────────────────────────────────────────────────
-- 1. Expand user_profiles role constraint
-- ─────────────────────────────────────────────────────
ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_role_check;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_role_check
  CHECK (role = ANY (ARRAY['admin'::text, 'user'::text, 'staff'::text, 'accountant'::text, 'office_staff'::text]));

-- ─────────────────────────────────────────────────────
-- 2. Authorization helper functions
-- ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_erp_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'staff', 'accountant', 'user')
  )
$$;

GRANT EXECUTE ON FUNCTION public.is_erp_staff() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.is_office_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = auth.uid()
      AND role = 'office_staff'
  )
$$;

GRANT EXECUTE ON FUNCTION public.is_office_staff() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  )
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.is_b2c_customer(p_customer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.customers
    WHERE id = p_customer_id
      AND category = 'B2C'
  )
$$;

GRANT EXECUTE ON FUNCTION public.is_b2c_customer(uuid) TO authenticated;

-- ─────────────────────────────────────────────────────
-- 3. Harden user_profiles against privilege escalation
-- ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Users can insert own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Admins can insert user_profiles" ON public.user_profiles;
CREATE POLICY "Admins can insert user_profiles"
  ON public.user_profiles FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can view all user_profiles" ON public.user_profiles;
CREATE POLICY "Admins can view all user_profiles"
  ON public.user_profiles FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update any user_profile" ON public.user_profiles;
CREATE POLICY "Admins can update any user_profile"
  ON public.user_profiles FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.guard_user_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;
  IF public.is_admin() THEN
    RETURN NEW;
  END IF;
  -- Non-admin users can only update display_name / updated_at on their own row
  NEW.id       := OLD.id;
  NEW.role     := OLD.role;
  NEW.username := OLD.username;
  NEW.email    := OLD.email;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_user_profile_update_tg ON public.user_profiles;
CREATE TRIGGER guard_user_profile_update_tg
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_profile_update();

-- ─────────────────────────────────────────────────────
-- 4. B2C-only policies & financial column guards on customers
-- ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Office staff can view B2C customers" ON public.customers;
CREATE POLICY "Office staff can view B2C customers"
  ON public.customers FOR SELECT
  TO authenticated
  USING (public.is_office_staff() AND category = 'B2C');

DROP POLICY IF EXISTS "Office staff can insert B2C customers" ON public.customers;
CREATE POLICY "Office staff can insert B2C customers"
  ON public.customers FOR INSERT
  TO authenticated
  WITH CHECK (public.is_office_staff() AND category = 'B2C');

DROP POLICY IF EXISTS "Office staff can update B2C customers" ON public.customers;
CREATE POLICY "Office staff can update B2C customers"
  ON public.customers FOR UPDATE
  TO authenticated
  USING (public.is_office_staff() AND category = 'B2C')
  WITH CHECK (public.is_office_staff() AND category = 'B2C');

CREATE OR REPLACE FUNCTION public.guard_office_customer_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_office_staff() THEN
    NEW.category        := 'B2C';
    NEW.opening_balance := 0;
    NEW.balance         := 0;
    NEW.total_revenue   := 0;
    NEW.gstin           := '';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_office_customer_insert_tg ON public.customers;
CREATE TRIGGER guard_office_customer_insert_tg
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_office_customer_insert();

CREATE OR REPLACE FUNCTION public.guard_customer_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- ERP staff can change anything
  IF public.is_erp_staff() THEN
    RETURN NEW;
  END IF;

  -- Service role / no auth context: leave alone
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Office staff can edit B2C profile fields (including email/is_active)
  -- but cannot change category or financial/GST fields.
  IF public.is_office_staff() THEN
    NEW.category        := OLD.category;
    NEW.opening_balance := OLD.opening_balance;
    NEW.balance         := OLD.balance;
    NEW.total_revenue   := OLD.total_revenue;
    NEW.gstin           := OLD.gstin;
    RETURN NEW;
  END IF;

  -- Website customer path: lock financial + categorisation columns to OLD values
  NEW.category         := OLD.category;
  NEW.is_active        := OLD.is_active;
  NEW.opening_balance  := OLD.opening_balance;
  NEW.balance          := OLD.balance;
  NEW.total_revenue    := COALESCE(OLD.total_revenue, NEW.total_revenue);
  NEW.gstin            := OLD.gstin;
  NEW.email            := OLD.email;

  RETURN NEW;
END $$;

-- ─────────────────────────────────────────────────────
-- 5. B2C client-scoped CRM tables for office_staff
-- ─────────────────────────────────────────────────────
DO $$
DECLARE
  t text;
  b2c_tables text[] := ARRAY[
    'customer_documents',
    'crm_notes',
    'crm_files',
    'product_recommendations'
  ];
BEGIN
  FOREACH t IN ARRAY b2c_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      CONTINUE;
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS "Office staff can view B2C %1$s" ON public.%1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Office staff can insert B2C %1$s" ON public.%1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Office staff can update B2C %1$s" ON public.%1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "Office staff can delete B2C %1$s" ON public.%1$I', t);

    EXECUTE format($p$
      CREATE POLICY "Office staff can view B2C %1$s"
        ON public.%1$I FOR SELECT TO authenticated
        USING (public.is_office_staff() AND public.is_b2c_customer(customer_id))
    $p$, t);

    EXECUTE format($p$
      CREATE POLICY "Office staff can insert B2C %1$s"
        ON public.%1$I FOR INSERT TO authenticated
        WITH CHECK (public.is_office_staff() AND public.is_b2c_customer(customer_id))
    $p$, t);

    EXECUTE format($p$
      CREATE POLICY "Office staff can update B2C %1$s"
        ON public.%1$I FOR UPDATE TO authenticated
        USING (public.is_office_staff() AND public.is_b2c_customer(customer_id))
        WITH CHECK (public.is_office_staff() AND public.is_b2c_customer(customer_id))
    $p$, t);

    EXECUTE format($p$
      CREATE POLICY "Office staff can delete B2C %1$s"
        ON public.%1$I FOR DELETE TO authenticated
        USING (public.is_office_staff() AND public.is_b2c_customer(customer_id))
    $p$, t);
  END LOOP;
END $$;

-- Tighten vastu_plans (previously broad Authenticated users can ... USING (true))
DO $$
DECLARE pol record;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='vastu_plans') THEN
    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname='public' AND tablename='vastu_plans' AND policyname LIKE 'Authenticated users can %'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.vastu_plans', pol.policyname);
    END LOOP;

    DROP POLICY IF EXISTS "ERP staff can manage vastu_plans" ON public.vastu_plans;
    CREATE POLICY "ERP staff can manage vastu_plans"
      ON public.vastu_plans FOR ALL TO authenticated
      USING (public.is_erp_staff())
      WITH CHECK (public.is_erp_staff());

    DROP POLICY IF EXISTS "Office staff can manage B2C vastu_plans" ON public.vastu_plans;
    CREATE POLICY "Office staff can manage B2C vastu_plans"
      ON public.vastu_plans FOR ALL TO authenticated
      USING (public.is_office_staff() AND public.is_b2c_customer(customer_id))
      WITH CHECK (public.is_office_staff() AND public.is_b2c_customer(customer_id));
  END IF;
END $$;

-- ─────────────────────────────────────────────────────
-- 6. Storage policies for customer-files bucket
-- ─────────────────────────────────────────────────────
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname='storage' AND tablename='objects'
      AND (policyname ILIKE '%customer%file%' OR policyname ILIKE '%customer_file%')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "ERP staff can manage customer-files" ON storage.objects;
CREATE POLICY "ERP staff can manage customer-files"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'customer-files' AND public.is_erp_staff())
  WITH CHECK (bucket_id = 'customer-files' AND public.is_erp_staff());

DROP POLICY IF EXISTS "Office staff can view B2C customer-files" ON storage.objects;
CREATE POLICY "Office staff can view B2C customer-files"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'customer-files'
    AND public.is_office_staff()
    AND (storage.foldername(name))[1] = 'documents'
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND c.category = 'B2C'
    )
  );

DROP POLICY IF EXISTS "Office staff can insert B2C customer-files" ON storage.objects;
CREATE POLICY "Office staff can insert B2C customer-files"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'customer-files'
    AND public.is_office_staff()
    AND (storage.foldername(name))[1] = 'documents'
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND c.category = 'B2C'
    )
  );

DROP POLICY IF EXISTS "Office staff can update B2C customer-files" ON storage.objects;
CREATE POLICY "Office staff can update B2C customer-files"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'customer-files'
    AND public.is_office_staff()
    AND (storage.foldername(name))[1] = 'documents'
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND c.category = 'B2C'
    )
  )
  WITH CHECK (
    bucket_id = 'customer-files'
    AND public.is_office_staff()
    AND (storage.foldername(name))[1] = 'documents'
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND c.category = 'B2C'
    )
  );

DROP POLICY IF EXISTS "Office staff can delete B2C customer-files" ON storage.objects;
CREATE POLICY "Office staff can delete B2C customer-files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'customer-files'
    AND public.is_office_staff()
    AND (storage.foldername(name))[1] = 'documents'
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id::text = (storage.foldername(name))[2]
        AND c.category = 'B2C'
    )
  );

-- ─────────────────────────────────────────────────────
-- 7. Calendar, Travel Plans & Inquiry Leads for office_staff
-- ─────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Office staff can view appointments" ON public.appointments;
CREATE POLICY "Office staff can view appointments"
  ON public.appointments FOR SELECT TO authenticated
  USING (
    public.is_office_staff()
    AND (customer_id IS NULL OR public.is_b2c_customer(customer_id))
  );

DROP POLICY IF EXISTS "Office staff can insert appointments" ON public.appointments;
CREATE POLICY "Office staff can insert appointments"
  ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (
    public.is_office_staff()
    AND (customer_id IS NULL OR public.is_b2c_customer(customer_id))
  );

DROP POLICY IF EXISTS "Office staff can update appointments" ON public.appointments;
CREATE POLICY "Office staff can update appointments"
  ON public.appointments FOR UPDATE TO authenticated
  USING (
    public.is_office_staff()
    AND (customer_id IS NULL OR public.is_b2c_customer(customer_id))
  )
  WITH CHECK (
    public.is_office_staff()
    AND (customer_id IS NULL OR public.is_b2c_customer(customer_id))
  );

DROP POLICY IF EXISTS "Office staff can delete appointments" ON public.appointments;
CREATE POLICY "Office staff can delete appointments"
  ON public.appointments FOR DELETE TO authenticated
  USING (
    public.is_office_staff()
    AND (customer_id IS NULL OR public.is_b2c_customer(customer_id))
  );

DROP POLICY IF EXISTS "Office staff can manage travel_plans" ON public.travel_plans;
CREATE POLICY "Office staff can manage travel_plans"
  ON public.travel_plans FOR ALL TO authenticated
  USING (public.is_office_staff())
  WITH CHECK (public.is_office_staff());

DROP POLICY IF EXISTS "Office staff can view inquiry_leads" ON public.inquiry_leads;
CREATE POLICY "Office staff can view inquiry_leads"
  ON public.inquiry_leads FOR SELECT TO authenticated
  USING (public.is_office_staff());

DROP POLICY IF EXISTS "Office staff can update inquiry_leads" ON public.inquiry_leads;
CREATE POLICY "Office staff can update inquiry_leads"
  ON public.inquiry_leads FOR UPDATE TO authenticated
  USING (public.is_office_staff())
  WITH CHECK (public.is_office_staff());

-- ─────────────────────────────────────────────────────
-- 8. Lock remaining broad financial/stock tables to is_erp_staff()
-- ─────────────────────────────────────────────────────
DO $$
DECLARE
  t text;
  pol record;
  lock_tables text[] := ARRAY[
    'sales_returns',
    'sales_return_items',
    'godown_transfers',
    'godown_transfer_items'
  ];
BEGIN
  FOREACH t IN ARRAY lock_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    FOR pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
    END LOOP;

    EXECUTE format($p$
      CREATE POLICY "ERP staff can manage %1$s"
        ON public.%1$I FOR ALL TO authenticated
        USING (public.is_erp_staff())
        WITH CHECK (public.is_erp_staff())
    $p$, t);
  END LOOP;
END $$;

-- Tighten shipping_rates staff policy (keep shipping_rates_public_read intact)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='shipping_rates') THEN
    DROP POLICY IF EXISTS shipping_rates_staff_all ON public.shipping_rates;
    CREATE POLICY shipping_rates_staff_all
      ON public.shipping_rates FOR ALL TO authenticated
      USING (public.is_erp_staff())
      WITH CHECK (public.is_erp_staff());
  END IF;
END $$;
