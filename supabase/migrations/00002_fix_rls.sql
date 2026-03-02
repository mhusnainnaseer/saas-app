-- 1. Create a security definer function to firmly bypass RLS recursion
CREATE OR REPLACE FUNCTION get_my_orgs()
RETURNS SETOF uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT org_id FROM org_memberships WHERE user_id = auth.uid();
$$;

-- 2. Drop the recursive policies
DROP POLICY IF EXISTS "Users are viewable by users in the same org." ON users;
DROP POLICY IF EXISTS "Users can view orgs they belong to." ON organizations;
DROP POLICY IF EXISTS "Users can view memberships in their orgs." ON org_memberships;

-- 3. Recreate them using the safe helper
CREATE POLICY "Users are viewable by users in the same org." ON users
  FOR SELECT USING (
    id = auth.uid() OR
    id IN (
      SELECT user_id FROM org_memberships WHERE org_id IN (SELECT get_my_orgs())
    )
  );

CREATE POLICY "Users can view orgs they belong to." ON organizations
  FOR SELECT USING ( id IN (SELECT get_my_orgs()) );

CREATE POLICY "Users can view memberships in their orgs." ON org_memberships
  FOR SELECT USING ( org_id IN (SELECT get_my_orgs()) );

-- 4. Create an RPC out of the creation logic so the frontend doesn't need raw INSERT RLS policies
CREATE OR REPLACE FUNCTION create_organization(org_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_org_id uuid;
BEGIN
  -- Insert the new organization
  INSERT INTO organizations (name)
  VALUES (org_name)
  RETURNING id INTO new_org_id;
  
  -- Insert default settings
  INSERT INTO org_settings (org_id)
  VALUES (new_org_id);
  
  -- Add the creator as the owner
  INSERT INTO org_memberships (org_id, user_id, role)
  VALUES (new_org_id, auth.uid(), 'owner');
  
  RETURN new_org_id;
END;
$$;
