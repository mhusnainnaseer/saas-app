-- 00009_team_permissions.sql
-- Strengthen Teams & Team Memberships permissions
-- - Only org owners/admins (and super_admins) can delete teams
-- - Only org owners/admins (and super_admins) can add/remove other users to/from teams
-- - Users can always remove themselves from a team (leave team)

-- TEAMS: Delete
-- Allow deletion of teams only for privileged org members.
-- "Owner/Admin" in the PRD maps to org_memberships.role IN ('owner', 'admin'),
-- and we also include 'super_admin' for platform-level admins.
CREATE POLICY "Delete teams" ON teams
  FOR DELETE USING (
    org_id IN (
      SELECT org_id
      FROM org_memberships
      WHERE user_id = auth.uid()
        AND role IN ('super_admin', 'owner', 'admin')
    )
  );


-- TEAM MEMBERSHIPS: Insert (add user to team)
-- Tighten insert policy so only privileged org members can add users to teams.
DROP POLICY IF EXISTS "Insert team_memberships" ON team_memberships;

CREATE POLICY "Insert team_memberships" ON team_memberships
  FOR INSERT WITH CHECK (
    team_id IN (
      SELECT t.id
      FROM teams t
      WHERE t.org_id IN (
        SELECT org_id
        FROM org_memberships
        WHERE user_id = auth.uid()
          AND role IN ('super_admin', 'owner', 'admin')
      )
    )
  );


-- TEAM MEMBERSHIPS: Delete (remove user from team)
-- 1) Any user can delete their own membership (leave team)
CREATE POLICY "Users can delete their own team memberships" ON team_memberships
  FOR DELETE USING ( auth.uid() = user_id );

-- 2) Org owners/admins/super_admins can remove users from any team in their orgs
CREATE POLICY "Admins can remove users from teams in their orgs" ON team_memberships
  FOR DELETE USING (
    team_id IN (
      SELECT t.id
      FROM teams t
      WHERE t.org_id IN (
        SELECT org_id
        FROM org_memberships
        WHERE user_id = auth.uid()
          AND role IN ('super_admin', 'owner', 'admin')
      )
    )
  );

