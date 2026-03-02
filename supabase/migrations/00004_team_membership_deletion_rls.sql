-- Add DELETE policy for team_memberships
-- 1. Users can leave teams (delete their own record)
-- 2. Org admins/owners can remove users from teams in their org

CREATE POLICY "Users can delete their own team memberships" ON team_memberships
  FOR DELETE USING ( auth.uid() = user_id );

CREATE POLICY "Admins can remove users from teams in their org" ON team_memberships
  FOR DELETE USING (
    team_id IN (
      SELECT id FROM teams 
      WHERE org_id IN (
        SELECT org_id FROM org_memberships 
        WHERE user_id = auth.uid() 
        AND role IN ('super_admin', 'owner', 'admin')
      )
    )
  );
