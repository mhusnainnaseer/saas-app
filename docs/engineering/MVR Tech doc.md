# MVR (Minimum Viable Release) — Technical Document
## Internal Communications SaaS Platform

> **Version:** 1.0 | **Status:** Draft | **Date:** February 25, 2026  
> **Authors:** Engineering & Product | **Classification:** Internal

---

## Table of Contents

1. [Purpose & Scope](#1-purpose--scope)
2. [MVR Definition](#2-mvr-definition)
3. [MVR Feature Set](#3-mvr-feature-set)
4. [Out of Scope for MVR](#4-out-of-scope-for-mvr)
5. [Technical Requirements for MVR](#5-technical-requirements-for-mvr)
6. [Service & API Specification](#6-service--api-specification)
7. [Database Schema (MVR)](#7-database-schema-mvr)
8. [Infrastructure Requirements](#8-infrastructure-requirements)
9. [Security Requirements (MVR Baseline)](#9-security-requirements-mvr-baseline)
10. [Testing Requirements](#10-testing-requirements)
11. [Acceptance Criteria](#11-acceptance-criteria)
12. [MVR Release Checklist](#12-mvr-release-checklist)
13. [Post-MVR Roadmap](#13-post-mvr-roadmap)

---

## 1. Purpose & Scope

This document defines the **Minimum Viable Release (MVR)** — the smallest complete, production-ready version of the Internal Communications SaaS platform that delivers core value while meeting baseline security, stability, and compliance requirements.

The MVR is not a prototype. It is a shippable, production-grade release intended for early adopter organizations. Every feature included must be fully functional, tested, and secure.

---

## 2. MVR Definition

### 2.1 MVR Goal

Enable organizations to onboard, configure their user structure, and conduct basic internal communications through a secure, role-governed messaging platform — accessible via web browser.

### 2.2 MVR Success Criteria

| Criterion | Target |
|-----------|--------|
| Organization onboarding | Admin can set up org and invite users end-to-end |
| Message delivery latency | < 500ms at p99 under standard load |
| Tenant isolation | Zero cross-tenant data access in automated tests |
| System uptime (staging) | ≥ 99% during 2-week pre-launch validation |
| Role enforcement | 100% of RBAC rules passing integration tests |
| Security scan | No critical or high severity findings unresolved |

### 2.3 MVR Non-Goals

The MVR does **not** need to:
- Support native mobile applications
- Support file/attachment sharing
- Support SSO / SAML authentication
- Implement advanced search across messages
- Support more than 50 simultaneous organizations at launch

---

## 3. MVR Feature Set

### 3.1 Feature Summary

| # | Feature | Priority | Notes |
|---|---------|----------|-------|
| F-01 | Super Admin — Organization lifecycle management | Must Have | Create, activate, deactivate orgs |
| F-02 | Organization Owner/Admin — User invitation & onboarding | Must Have | Email invite flow |
| F-03 | Role-Based Access Control (all 6 roles) | Must Have | Full RBAC enforcement |
| F-04 | Multi-org user membership | Must Have | Same email, different orgs |
| F-05 | Team creation and membership management | Must Have | Admin manages teams |
| F-06 | Threaded messaging — create, send, reply | Must Have | Text-only for MVR |
| F-07 | Thread access control (assigned threads) | Must Have | Participant-based visibility |
| F-08 | Message editing (within time window) | Must Have | Default 15-minute window |
| F-09 | Message moderation (Admin soft delete) | Must Have | Soft delete + tombstone display |
| F-10 | Real-time in-app notifications | Must Have | WebSocket delivery |
| F-11 | Email notifications | Must Have | Immediate mode only |
| F-12 | Notification preferences (enable/disable per channel) | Should Have | Per user per org |
| F-13 | Audit logging | Must Have | Immutable action log |
| F-14 | User profile (name, email, password management) | Must Have | Basic profile |
| F-15 | Organization context switching (multi-org users) | Must Have | UI context selector |

### 3.2 Feature Detail

#### F-01: Organization Lifecycle Management (Super Admin)

- Super Admin can create an organization with name + owner email
- System sends invitation email to owner
- Super Admin can deactivate/reactivate organizations
- Deactivation immediately invalidates all active sessions for org users

#### F-02: User Invitation & Onboarding

- Owner/Admin inputs email + role → system sends invitation email
- Invitee clicks link → if new user, completes registration; if existing, confirms membership
- Admin can view pending invitations and cancel them

#### F-03: Role-Based Access Control

All 6 roles implemented with full permission enforcement:
- `super_admin` — platform management only
- `owner` / `admin` — full org control (treated as a single role in MVR)
- `staff_internal` — create/reply/edit in accessible threads
- `staff_external` — reply to assigned threads only
- `vendor` — reply to assigned threads only
- `user` — send messages to teams/admins; view only own threads

#### F-04: Multi-Org Membership

- Users may belong to multiple organizations with different roles
- Login returns all org memberships; user selects active org
- Switching org context re-evaluates permissions

#### F-05: Team Management

- Admin can create/rename/delete teams
- Admin can add/remove members from teams
- Team creation auto-creates a default team thread

#### F-06: Threaded Messaging

- Thread types: team thread (tied to a team), direct thread (no team, assigned participants)
- Messages support plain text (UTF-8), up to 10,000 characters
- Threads show messages in chronological order, paginated (50 messages per page, cursor-based)

#### F-07: Thread Access Control

- Thread visibility enforced via `thread_participants` table
- Team threads: auto-participants = all team members + Owner/Admin
- Assigned threads: Admin explicitly assigns participants
- Users outside `thread_participants` receive 403 on any access attempt

#### F-08: Message Editing

- Sender can edit own message within configurable window (default: 15 min)
- Edited messages show `(edited)` label + edit timestamp
- Admin configurable: edit window duration per org (0 = disabled)

#### F-09: Message Moderation

- Admin can delete any message in the org
- Deleted message replaced with: *"This message was removed by a moderator."*
- Message content retained in DB with `deleted_at` + `deleted_by` for audit

#### F-10: Real-Time In-App Notifications

- New messages in accessible threads trigger immediate in-app notification
- Notification badge count shown in UI
- User can mark notifications as read (individual or bulk)

#### F-11: Email Notifications

- Triggered when user is offline (no active WebSocket connection)
- Email includes: sender name, thread name, message preview (first 200 chars), deep link
- Default: enabled; user can disable per org

#### F-13: Audit Logging

Events logged (at minimum):
- `user.login`, `user.logout`, `user.invited`, `user.role_changed`
- `message.created`, `message.edited`, `message.deleted`
- `thread.created`, `thread.archived`
- `team.created`, `team.deleted`, `team.member_added`, `team.member_removed`
- `org.created`, `org.deactivated`, `org.reactivated`

---

## 4. Out of Scope for MVR

The following are explicitly deferred to post-MVR phases:

| Feature | Target Phase |
|---------|-------------|
| Native iOS / Android apps | Phase 2 |
| File and image attachments | Phase 2 |
| SSO / SAML / OAuth login | Phase 2 |
| Message search | Phase 2 |
| @ mentions and notifications | Phase 2 |
| Push notifications (FCM/APNs) | Phase 2 |
| Message reactions / emoji | Phase 3 |
| Message threads (nested replies) | Phase 3 |
| Data export (org backup) | Phase 2 |
| Advanced admin analytics dashboard | Phase 3 |
| Custom org branding / white-label | Phase 3 |
| API webhooks for external integrations | Phase 3 |

---

## 5. Technical Requirements for MVR

### 5.1 Language & Framework Stack

| Layer | Technology | Rationale |
|-------|-----------|-----------|
| Backend API | Node.js (TypeScript) + Express or Fastify | Fast iteration, strong typing, large ecosystem |
| Realtime Layer | Socket.io (Node.js) | WebSocket with fallback, Redis adapter for multi-node |
| Frontend | React (TypeScript) + Vite | Component-based, fast build |
| Database | PostgreSQL 15+ | ACID compliance, row-level security, JSONB for settings |
| Cache / PubSub | Redis 7+ | Session tokens, WebSocket fan-out, notification queues |
| ORM | Prisma or TypeORM | Type-safe queries with mandatory scoping |
| Email | Nodemailer + SendGrid | SMTP delivery |

### 5.2 Performance Targets (MVR)

| Metric | Target |
|--------|--------|
| Message send → delivery (same org, online recipient) | < 500ms p99 |
| REST API response time (p95) | < 200ms |
| Auth token validation (per request) | < 10ms |
| Thread load (50 messages) | < 300ms |
| Concurrent WebSocket connections (launch) | ≥ 5,000 |
| Concurrent organizations | ≥ 50 |

### 5.3 Availability & Reliability (MVR)

| Metric | Target |
|--------|--------|
| Uptime | ≥ 99.9% |
| Planned maintenance window | ≤ 2 hours/month, off-peak |
| RTO (recovery time objective) | ≤ 4 hours |
| RPO (recovery point objective) | ≤ 1 hour |

---

## 6. Service & API Specification

### 6.1 Services Required for MVR

| Service | Description | Technology |
|---------|-------------|-----------|
| `api-gateway` | Request routing, rate limiting, auth pre-validation | NGINX or Express middleware |
| `auth-service` | Login, registration, JWT, invitations | Node.js |
| `messaging-service` | Threads, messages, moderation | Node.js |
| `teams-service` | Team CRUD and membership | Node.js |
| `notification-service` | In-app + email dispatch | Node.js |
| `realtime-service` | WebSocket server | Node.js + Socket.io |
| `web-client` | SPA frontend | React |

### 6.2 Core API Endpoints (MVR)

#### Authentication

| Method | Path | Auth Required | Description |
|--------|------|:-------------:|-------------|
| POST | `/auth/register` | No | Register via invite token |
| POST | `/auth/login` | No | Login → JWT + refresh token |
| POST | `/auth/logout` | Yes | Invalidate session |
| POST | `/auth/refresh` | No | Refresh JWT |
| GET | `/auth/me` | Yes | Current user + org memberships |

#### Organizations (Super Admin)

| Method | Path | Role Required | Description |
|--------|------|:-------------:|-------------|
| GET | `/platform/orgs` | super_admin | List all organizations |
| POST | `/platform/orgs` | super_admin | Create organization |
| GET | `/platform/orgs/:id` | super_admin | Get organization detail |
| PATCH | `/platform/orgs/:id` | super_admin | Update organization |
| POST | `/platform/orgs/:id/deactivate` | super_admin | Deactivate organization |

#### Users & Roles (Org Scoped — Header: `X-Org-Id`)

| Method | Path | Role Required | Description |
|--------|------|:-------------:|-------------|
| GET | `/org/users` | admin | List org users |
| POST | `/org/users/invite` | admin | Invite user |
| PATCH | `/org/users/:id/role` | admin | Change user role |
| DELETE | `/org/users/:id` | admin | Remove user from org |
| GET | `/org/invitations` | admin | List pending invitations |
| DELETE | `/org/invitations/:id` | admin | Cancel invitation |

#### Teams

| Method | Path | Role Required | Description |
|--------|------|:-------------:|-------------|
| GET | `/org/teams` | any | List teams user is member of |
| POST | `/org/teams` | admin | Create team |
| GET | `/org/teams/:id` | team_member | Get team details |
| PATCH | `/org/teams/:id` | admin | Update team |
| DELETE | `/org/teams/:id` | admin | Delete team |
| POST | `/org/teams/:id/members` | admin | Add member |
| DELETE | `/org/teams/:id/members/:uid` | admin | Remove member |

#### Threads & Messages

| Method | Path | Role Required | Description |
|--------|------|:-------------:|-------------|
| GET | `/org/threads` | any | List accessible threads (paginated) |
| POST | `/org/threads` | admin, staff_internal | Create thread |
| GET | `/org/threads/:id` | participant | Thread detail |
| POST | `/org/threads/:id/participants` | admin | Add participant to thread |
| GET | `/org/threads/:id/messages` | participant | List messages (cursor paginated) |
| POST | `/org/threads/:id/messages` | participant (role-gated) | Send message |
| PATCH | `/org/messages/:id` | message_owner (within window) | Edit message |
| DELETE | `/org/messages/:id` | admin or message_owner | Soft delete message |

#### Notifications

| Method | Path | Role Required | Description |
|--------|------|:-------------:|-------------|
| GET | `/org/notifications` | any | List notifications (unread first) |
| POST | `/org/notifications/read` | any | Mark notification(s) as read |
| GET | `/org/me/notification-prefs` | any | Get notification preferences |
| PUT | `/org/me/notification-prefs` | any | Update notification preferences |

### 6.3 WebSocket Events (MVR)

#### Client → Server

| Event | Payload | Description |
|-------|---------|-------------|
| `auth` | `{ token, org_id }` | Authenticate WebSocket connection |
| `join_thread` | `{ thread_id }` | Subscribe to thread updates |
| `leave_thread` | `{ thread_id }` | Unsubscribe from thread |
| `typing` | `{ thread_id }` | Typing indicator (optional for MVR) |

#### Server → Client

| Event | Payload | Description |
|-------|---------|-------------|
| `message.new` | `{ thread_id, message }` | New message in subscribed thread |
| `message.edited` | `{ thread_id, message_id, content, edited_at }` | Message was edited |
| `message.deleted` | `{ thread_id, message_id }` | Message was moderated |
| `notification.new` | `{ notification }` | New in-app notification |

---

## 7. Database Schema (MVR)

### 7.1 Full DDL (PostgreSQL)

```sql
-- Organizations
CREATE TABLE organizations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(255) NOT NULL,
  status      VARCHAR(50) NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','suspended','deactivated')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Organization Settings (1:1 with organizations)
CREATE TABLE org_settings (
  org_id              UUID PRIMARY KEY REFERENCES organizations(id),
  message_edit_window INT NOT NULL DEFAULT 900, -- seconds (15 min default)
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Users (global identity)
CREATE TABLE users (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email        VARCHAR(255) UNIQUE NOT NULL,
  display_name VARCHAR(255),
  password_hash VARCHAR(255),  -- null for invite-only until registered
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Organization Memberships (user-org-role junction)
CREATE TABLE org_memberships (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id),
  org_id     UUID NOT NULL REFERENCES organizations(id),
  role       VARCHAR(50) NOT NULL
               CHECK (role IN ('owner','admin','staff_internal',
                               'staff_external','vendor','user')),
  status     VARCHAR(50) NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','suspended','invited')),
  invited_by UUID REFERENCES users(id),
  joined_at  TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, org_id)
);

-- Invitations
CREATE TABLE invitations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES organizations(id),
  email       VARCHAR(255) NOT NULL,
  role        VARCHAR(50) NOT NULL,
  token       VARCHAR(255) UNIQUE NOT NULL,
  invited_by  UUID NOT NULL REFERENCES users(id),
  expires_at  TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Teams
CREATE TABLE teams (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES organizations(id),
  name       VARCHAR(255) NOT NULL,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(org_id, name)
);

-- Team Memberships
CREATE TABLE team_memberships (
  team_id    UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id),
  added_by   UUID NOT NULL REFERENCES users(id),
  added_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (team_id, user_id)
);

-- Threads
CREATE TABLE threads (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES organizations(id),
  team_id    UUID REFERENCES teams(id),  -- null = direct thread
  created_by UUID NOT NULL REFERENCES users(id),
  title      VARCHAR(500),
  status     VARCHAR(50) NOT NULL DEFAULT 'active'
               CHECK (status IN ('active','archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Thread Participants
CREATE TABLE thread_participants (
  thread_id   UUID NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id),
  access_type VARCHAR(50) NOT NULL DEFAULT 'member'
                CHECK (access_type IN ('owner','member','assigned')),
  added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (thread_id, user_id)
);

-- Messages
CREATE TABLE messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id   UUID NOT NULL REFERENCES threads(id),
  org_id      UUID NOT NULL REFERENCES organizations(id),  -- denormalized for isolation
  sender_id   UUID NOT NULL REFERENCES users(id),
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  edited_at   TIMESTAMPTZ,
  deleted_at  TIMESTAMPTZ,
  deleted_by  UUID REFERENCES users(id)
);

-- Notifications
CREATE TABLE notifications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id),
  org_id       UUID NOT NULL REFERENCES organizations(id),
  type         VARCHAR(50) NOT NULL CHECK (type IN ('message','system')),
  reference_id UUID,  -- FK to messages or threads depending on type
  read_at      TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Notification Preferences
CREATE TABLE notification_preferences (
  user_id    UUID NOT NULL REFERENCES users(id),
  org_id     UUID NOT NULL REFERENCES organizations(id),
  in_app     BOOLEAN NOT NULL DEFAULT TRUE,
  email_mode VARCHAR(50) NOT NULL DEFAULT 'immediate'
               CHECK (email_mode IN ('immediate','disabled')),
  PRIMARY KEY (user_id, org_id)
);

-- Audit Logs (append only — no updates or deletes permitted)
CREATE TABLE audit_logs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        UUID,  -- null for platform-level events
  user_id       UUID NOT NULL REFERENCES users(id),
  action        VARCHAR(100) NOT NULL,
  resource_type VARCHAR(100),
  resource_id   UUID,
  ip_address    INET,
  metadata      JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_messages_thread   ON messages(org_id, thread_id, created_at DESC);
CREATE INDEX idx_messages_sender   ON messages(sender_id, org_id);
CREATE INDEX idx_notifications_user ON notifications(user_id, org_id, read_at);
CREATE INDEX idx_audit_org          ON audit_logs(org_id, created_at DESC);
CREATE INDEX idx_audit_user         ON audit_logs(user_id, created_at DESC);
CREATE INDEX idx_threads_org        ON threads(org_id, status);
CREATE INDEX idx_memberships_user   ON org_memberships(user_id, status);
```

---

## 8. Infrastructure Requirements

### 8.1 MVR Environment Specification

| Component | MVR Spec | Notes |
|-----------|----------|-------|
| PostgreSQL | RDS `db.t3.medium` (Multi-AZ) | Upgrade to `db.m5` at scale |
| Redis | ElastiCache `cache.t3.medium` (single node) | Cluster mode at scale |
| API Services | 2× ECS tasks per service, `0.5 vCPU / 1GB RAM` | Auto-scale on CPU |
| WebSocket Service | 2× ECS tasks, `0.5 vCPU / 512MB RAM` | Scale on connection count |
| Web Frontend | S3 + CloudFront | Static asset delivery |
| Load Balancer | AWS ALB (HTTPS + WSS) | Target group per service |

### 8.2 Environment Tiers

| Environment | Purpose | Deployment |
|-------------|---------|-----------|
| `local` | Developer machines (Docker Compose) | Manual |
| `staging` | Integration testing, UAT | Auto on PR merge to `main` |
| `production` | Live platform | Manual promotion with approval |

### 8.3 Docker Compose (Local Dev)

All services runnable locally via `docker-compose up`:
- PostgreSQL, Redis, all backend services, web client
- Seed scripts for test organizations, users, and sample data
- Mock email (Mailhog) — no external SMTP required locally

---

## 9. Security Requirements (MVR Baseline)

| Requirement | Implementation |
|-------------|---------------|
| Password hashing | bcrypt, cost factor 12 |
| JWT signing | RS256, private key in Secrets Manager |
| Token expiry | JWT: 15 min; Refresh: 7 days |
| TLS | TLS 1.2+ enforced on ALB; HTTP redirected to HTTPS |
| CORS | Strict allowlist (only known client origin) |
| Rate limiting | 100 req/min per user on API Gateway |
| SQL injection | Parameterized queries enforced via ORM |
| Input validation | All user inputs validated and sanitized (Zod schema validation) |
| Tenant isolation tests | Automated test suite verifying cross-tenant access is blocked |
| Secrets management | All credentials in AWS Secrets Manager; no secrets in code or env files |
| Dependency scanning | Automated CVE scan on every CI build (`npm audit` + Snyk) |

---

## 10. Testing Requirements

### 10.1 Test Coverage Targets (MVR Gate)

| Test Type | Coverage Target | Tooling |
|-----------|:--------------:|---------|
| Unit Tests | ≥ 80% line coverage | Jest |
| Integration Tests (API) | All critical paths | Supertest + Jest |
| Tenant Isolation Tests | 100% of cross-tenant scenarios | Custom test suite |
| RBAC Tests | All role × resource combinations | Integration tests |
| E2E Tests | Core user journeys | Playwright |
| Load Test | 500 concurrent users, 10 min sustained | k6 |
| Security SAST | No critical/high findings | Snyk / SonarQube |

### 10.2 Mandatory Test Scenarios

The following scenarios must pass before MVR release:

- [ ] User from Org A cannot access messages from Org B under any request manipulation
- [ ] Vendor cannot access any thread they are not explicitly assigned to
- [ ] Staff External cannot create new threads
- [ ] User role can send messages to Admin and team; cannot view other users' threads
- [ ] Admin can delete any message in their org; Staff Internal cannot
- [ ] Super Admin cannot read org message content (metadata only)
- [ ] Deactivated org: all users immediately receive 401 on next request
- [ ] Message edit window is enforced (attempt after window returns 403)
- [ ] JWT with tampered org claim is rejected
- [ ] Rate limiting returns 429 at 101st request within 60 seconds

---

## 11. Acceptance Criteria

### 11.1 Functional Acceptance (All Must Pass)

| ID | Criterion |
|----|-----------|
| AC-01 | Super Admin can create an org; owner receives invite email within 60 seconds |
| AC-02 | Owner completes onboarding and creates a team in ≤ 10 minutes |
| AC-03 | Admin invites a Vendor; Vendor can only see their assigned threads |
| AC-04 | Staff Internal sends message; all team members receive in-app notification < 500ms |
| AC-05 | Admin deletes a message; tombstone displays to all thread participants |
| AC-06 | User with two org memberships can switch between orgs without re-logging in |
| AC-07 | Email notification received within 30 seconds for offline user |
| AC-08 | Message edited within 15-minute window shows `(edited)` label |
| AC-09 | Attempt to edit message after 15 minutes returns an error |
| AC-10 | Super Admin deactivates org; all org users get 401 on next API call |

### 11.2 Non-Functional Acceptance

| ID | Criterion |
|----|-----------|
| AC-NF-01 | p99 message delivery latency < 500ms under 500 concurrent users (k6 load test) |
| AC-NF-02 | No cross-tenant data exposure found in automated isolation test suite |
| AC-NF-03 | No critical or high severity security findings in SAST scan |
| AC-NF-04 | 100% RBAC test scenarios passing in CI |
| AC-NF-05 | System sustains 99%+ uptime over 2-week staging validation period |

---

## 12. MVR Release Checklist

### Pre-Release

- [ ] All AC-01 through AC-10 acceptance criteria verified
- [ ] All AC-NF-01 through AC-NF-05 non-functional criteria verified
- [ ] Tenant isolation test suite: 100% pass
- [ ] RBAC test matrix: 100% pass
- [ ] k6 load test: passed at 500 concurrent users
- [ ] SAST scan: no critical/high unresolved findings
- [ ] Penetration test (or scoped pre-launch assessment): complete
- [ ] Database migrations validated on production-like data volume
- [ ] Rollback plan documented and tested
- [ ] Monitoring alerts configured (error rate, latency, DB connections)
- [ ] Runbooks written for: deploy, rollback, DB failover, service restart
- [ ] SMTP provider account configured with production sender domain
- [ ] DNS and TLS certificates provisioned

### Launch Day

- [ ] Blue/green deployment executed
- [ ] Smoke tests passed on production
- [ ] First organization onboarded by QA team
- [ ] Error rate monitoring active — no spikes in first 30 minutes
- [ ] On-call engineer assigned for 48-hour launch window

---

## 13. Post-MVR Roadmap

| Phase | Features |
|-------|---------|
| Phase 2 | File/image attachments, push notifications (FCM/APNs), SSO/SAML, data export, message search |
| Phase 3 | @ mentions, message reactions, nested replies, advanced admin analytics, custom org branding |
| Phase 4 | Native iOS app, native Android app, API webhooks, third-party integrations |

---

*End of MVR Technical Document*
