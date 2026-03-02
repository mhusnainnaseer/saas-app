# Architecture Document
## Internal Communications SaaS Platform

> **Version:** 1.0 | **Status:** Draft | **Date:** February 25, 2026  
> **Authors:** Engineering Team | **Classification:** Internal

---

## Table of Contents

1. [Overview](#1-overview)
2. [Architectural Goals & Principles](#2-architectural-goals--principles)
3. [System Context](#3-system-context)
4. [High-Level Architecture](#4-high-level-architecture)
5. [Multi-Tenant Architecture](#5-multi-tenant-architecture)
6. [Component Architecture](#6-component-architecture)
7. [Data Architecture](#7-data-architecture)
8. [Authentication & Authorization Architecture](#8-authentication--authorization-architecture)
9. [Messaging Architecture](#9-messaging-architecture)
10. [Notification Architecture](#10-notification-architecture)
11. [Infrastructure & Deployment](#11-infrastructure--deployment)
12. [Security Architecture](#12-security-architecture)
13. [Scalability & Resilience](#13-scalability--resilience)
14. [Architecture Decision Records (ADRs)](#14-architecture-decision-records-adrs)

---

## 1. Overview

The Internal Communications SaaS Platform is a cloud-native, multi-tenant application that enables structured, role-governed communication within organizations. This document describes the architectural design of the platform, including component structure, data flow, infrastructure topology, and key design decisions.

The architecture prioritizes:
- **Strict tenant isolation** — no data leakage between organizations
- **Role-based access enforcement** — at every layer of the stack
- **Real-time communication** — low-latency message delivery
- **Horizontal scalability** — to support growth in tenants and users

---

## 2. Architectural Goals & Principles

### 2.1 Goals

| Goal | Description |
|------|-------------|
| Tenant Isolation | Complete separation of all data, sessions, and communications per organization |
| Security First | Authentication, authorization, and encryption enforced at every boundary |
| Real-Time Performance | Sub-500ms message delivery at the 99th percentile |
| High Availability | 99.9% uptime SLA |
| Extensibility | Modular design to support future features (file attachments, SSO, native mobile apps) |

### 2.2 Principles

- **Separation of Concerns** — Each service owns a single bounded domain
- **Defense in Depth** — Multiple security layers (network, app, data)
- **Fail Safe** — Services degrade gracefully; partial failures do not cascade
- **API-First** — All capabilities exposed via versioned REST APIs
- **Immutable Audit Trail** — All user actions are logged and never deleted
- **Zero Trust Network** — No implicit trust between services; all inter-service calls are authenticated

---

## 3. System Context

```
┌─────────────────────────────────────────────────────────────────┐
│                        EXTERNAL ACTORS                          │
│                                                                 │
│   [Web Browser]   [Mobile Browser]   [Email Client]            │
│         │               │                  │                   │
└─────────┼───────────────┼──────────────────┼───────────────────┘
          │               │                  │
          ▼               ▼                  ▼
┌─────────────────────────────────────────────────────────────────┐
│                  INTERNAL COMMS SAAS PLATFORM                   │
│                                                                 │
│   ┌────────────┐    ┌─────────────┐    ┌──────────────────┐    │
│   │  Web App   │    │  REST API   │    │  Realtime Layer  │    │
│   │ (Frontend) │    │  Gateway    │    │  (WebSocket)     │    │
│   └────────────┘    └─────────────┘    └──────────────────┘    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
          │
          ▼
┌────────────────────────────────────────────────┐
│              EXTERNAL SERVICES                 │
│  [SMTP Provider]  [Push (FCM/APNs)]  [Storage] │
└────────────────────────────────────────────────┘
```

### 3.1 User Roles Interacting with the System

| Actor | Interface | Description |
|-------|-----------|-------------|
| Super Admin | Web App / Admin Console | Platform-level management |
| Organization Owner/Admin | Web App | Organization configuration and management |
| Staff Internal | Web App | Full internal messaging |
| Staff External | Web App | Limited scoped messaging |
| Vendor | Web App | Vendor-assigned thread access only |
| User | Web App | Send messages to teams/admins only |

---

## 4. High-Level Architecture

The platform is built on a **layered microservices architecture** with a shared infrastructure backbone.

```
┌──────────────────────────────────────────────────────────────────────┐
│                          CLIENT LAYER                                │
│         Web SPA (React/Vue)        Mobile Browser (Responsive)       │
└──────────────────────────┬───────────────────────────────────────────┘
                           │  HTTPS / WSS
┌──────────────────────────▼───────────────────────────────────────────┐
│                         API GATEWAY                                  │
│          Rate Limiting · Auth Token Validation · Routing             │
│          Tenant Context Injection · Request Logging                  │
└──────┬─────────────────┬──────────────────┬───────────────┬──────────┘
       │                 │                  │               │
       ▼                 ▼                  ▼               ▼
┌────────────┐   ┌──────────────┐   ┌───────────┐   ┌────────────────┐
│   Auth     │   │  Messaging   │   │   Teams   │   │  Notification  │
│  Service   │   │   Service    │   │  Service  │   │    Service     │
└─────┬──────┘   └──────┬───────┘   └─────┬─────┘   └───────┬────────┘
      │                 │                  │                  │
      ▼                 ▼                  ▼                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│                        DATA LAYER                                    │
│   PostgreSQL (Primary DB)    Redis (Cache/PubSub)    Object Storage  │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 5. Multi-Tenant Architecture

### 5.1 Tenancy Model

The platform uses a **shared database, row-level isolation** tenancy model:

- A single PostgreSQL cluster hosts all tenant data
- Every table that holds tenant-specific data includes an `org_id` column
- Database queries are **always** filtered by `org_id` at the ORM or query-builder level
- Middleware intercepts every request to inject and validate the tenant context

### 5.2 Tenant Isolation Enforcement Points

```
Request → API Gateway
            │
            ├─ [1] Token Validation (JWT must contain valid org claim)
            │
            ├─ [2] Tenant Context Middleware (extracts + validates org_id)
            │
            ├─ [3] RBAC Middleware (evaluates role within org context)
            │
            └─ [4] ORM Query Scoping (all queries auto-filter by org_id)
```

Every isolation enforcement point must pass independently. Failure at any layer rejects the request.

### 5.3 Tenant Data Partitioning

| Data Type | Isolation Method |
|-----------|-----------------|
| User Memberships | `org_memberships` table with `org_id` FK |
| Messages | `messages.org_id` — never queryable without org context |
| Teams | `teams.org_id` — full scoping |
| Threads | `threads.org_id` — full scoping |
| Settings | Separate `org_settings` record per tenant |
| File Assets (Phase 2) | Separate object storage bucket prefix per tenant |

### 5.4 Tenant Lifecycle States

```
CREATED → ACTIVE → SUSPENDED → DEACTIVATED → ARCHIVED
                ↑_________↓
          (reactivatable)
```

---

## 6. Component Architecture

### 6.1 Auth Service

**Responsibilities:** User registration, login, JWT issuance, token refresh, session invalidation, invitation management.

**Key Flows:**
- Login → validate credentials → issue short-lived JWT (15 min) + refresh token (7 days)
- Token refresh → validate refresh token → issue new JWT
- Invitation → generate signed invite token → email user → on acceptance, create membership record

**Dependencies:** PostgreSQL (users, memberships, tokens), Redis (refresh token blacklist), SMTP

### 6.2 Messaging Service

**Responsibilities:** Thread creation, message CRUD, moderation, access control enforcement, real-time event emission.

**Key Design Choices:**
- Messages are **append-only** in storage; edits create an edit record; deletes are soft-deletes
- Thread access is determined by `thread_participants` table, resolved at query time
- On message send, the service emits an event to the Realtime Layer and the Notification Service via Redis PubSub

**Dependencies:** PostgreSQL, Redis PubSub, Teams Service (for team membership resolution)

### 6.3 Teams Service

**Responsibilities:** Team CRUD, team membership management, resolving team-to-user relationships.

**Dependencies:** PostgreSQL

### 6.4 Notification Service

**Responsibilities:** Consuming messaging events, dispatching in-app, email, and push notifications based on user preferences and online status.

**Dispatch Logic:**
```
Message Event Received
        │
        ├─ Is user online (WebSocket active)?
        │       └─ YES → In-app realtime notification
        │       └─ NO  → Queue email notification (with delay/digest)
        │
        └─ Push notification preference enabled?
                └─ YES → Dispatch to FCM/APNs
```

**Dependencies:** Redis PubSub, SMTP Provider, FCM/APNs, PostgreSQL (notification records, user preferences)

### 6.5 API Gateway

**Responsibilities:** TLS termination, request routing, rate limiting (100 req/min per user), auth token pre-validation, request/response logging.

**Does NOT handle:** Business logic, database queries, or service-specific authorization.

### 6.6 Realtime Layer (WebSocket Server)

**Responsibilities:** Maintaining persistent WebSocket connections per authenticated user, broadcasting real-time message events to connected clients.

**Scaling Strategy:** Stateless WebSocket nodes backed by Redis PubSub — any node can receive an event and broadcast to locally connected clients.

---

## 7. Data Architecture

### 7.1 Core Schema (Logical)

```
organizations
  ├── id (PK)
  ├── name
  ├── status  [active | suspended | deactivated]
  └── settings_id (FK → org_settings)

users
  ├── id (PK)
  └── email (UNIQUE)

org_memberships
  ├── id (PK)
  ├── user_id (FK → users)
  ├── org_id  (FK → organizations)
  ├── role    [super_admin | owner | admin | staff_internal | staff_external | vendor | user]
  └── status  [active | suspended | invited]

teams
  ├── id (PK)
  ├── org_id (FK → organizations)
  └── name

team_memberships
  ├── team_id (FK → teams)
  └── user_id (FK → users)

threads
  ├── id (PK)
  ├── org_id  (FK → organizations)
  ├── team_id (FK → teams, nullable)
  ├── created_by (FK → users)
  └── status  [active | archived]

thread_participants
  ├── thread_id (FK → threads)
  ├── user_id   (FK → users)
  └── access_type [owner | member | assigned]

messages
  ├── id (PK)
  ├── thread_id   (FK → threads)
  ├── org_id      (FK → organizations)  ← ALWAYS present for isolation
  ├── sender_id   (FK → users)
  ├── content     (encrypted at rest)
  ├── created_at
  ├── edited_at   (nullable)
  └── deleted_at  (nullable, soft delete)

notifications
  ├── id (PK)
  ├── user_id      (FK → users)
  ├── org_id       (FK → organizations)
  ├── type         [message | mention | system]
  ├── reference_id (FK → messages or threads)
  └── read_at      (nullable)

audit_logs
  ├── id (PK)
  ├── org_id
  ├── user_id
  ├── action        [login | message_create | message_delete | role_change | ...]
  ├── resource_type
  ├── resource_id
  ├── ip_address
  └── created_at   ← IMMUTABLE, never deleted
```

### 7.2 Indexing Strategy

| Table | Indexes |
|-------|---------|
| `messages` | `(org_id, thread_id, created_at DESC)` — primary query pattern |
| `org_memberships` | `(user_id, org_id)` UNIQUE, `(org_id, role)` |
| `thread_participants` | `(thread_id, user_id)` UNIQUE |
| `notifications` | `(user_id, org_id, read_at)` |
| `audit_logs` | `(org_id, created_at DESC)`, `(user_id, created_at DESC)` |

### 7.3 Data Retention

- **Messages (soft-deleted):** Retained for configurable org period (default 1 year)
- **Audit Logs:** Immutable, retained for minimum 3 years (compliance)
- **Notifications:** Retained for 90 days; purged on schedule
- **Sessions/Tokens:** Refresh tokens expire after 7 days; blacklisted on logout

---

## 8. Authentication & Authorization Architecture

### 8.1 Authentication Flow

```
User → POST /auth/login
         │
         ├─ Validate email + password (bcrypt compare)
         ├─ Check account status (active, not suspended)
         ├─ Fetch org memberships
         │
         ├─ Issue JWT:
         │     payload: { user_id, email, orgs: [{org_id, role}], iat, exp }
         │     signed with RS256 private key
         │
         └─ Issue Refresh Token (opaque, stored in Redis with TTL)
```

### 8.2 JWT Structure

```json
{
  "sub": "user_uuid",
  "email": "user@example.com",
  "orgs": [
    { "org_id": "org_uuid_a", "role": "staff_internal" },
    { "org_id": "org_uuid_b", "role": "vendor" }
  ],
  "iat": 1709000000,
  "exp": 1709000900
}
```

### 8.3 Authorization Flow

```
Incoming Request + JWT + X-Org-Id header
         │
         ├─ [1] Verify JWT signature (RS256 public key)
         ├─ [2] Check token expiry
         ├─ [3] Validate X-Org-Id exists in JWT orgs array
         ├─ [4] Extract role for the active org
         ├─ [5] RBAC check: does this role permit the requested action?
         │
         └─ PASS → Handler executes with (user_id, org_id, role) context
            FAIL → 401 / 403 response
```

### 8.4 Role Enforcement Matrix

| Resource | Super Admin | Owner/Admin | Staff Internal | Staff External | Vendor | User |
|----------|:-----------:|:-----------:|:--------------:|:--------------:|:------:|:----:|
| Create Org | ✓ | — | — | — | — | — |
| Manage Users | — | ✓ | — | — | — | — |
| Read All Threads | — | ✓ | — | — | — | — |
| Create Message | — | ✓ | ✓ | — | — | ✓* |
| Reply to Thread | — | ✓ | ✓ | ✓ | ✓ | — |
| Delete Any Message | — | ✓ | — | — | — | — |
| Assign Roles | — | ✓ | — | — | — | — |

*User role can send messages to teams, admins, or owners only

---

## 9. Messaging Architecture

### 9.1 Message Lifecycle

```
User Sends Message
       │
       ▼
[1] API Gateway — Auth + rate limit check
       │
       ▼
[2] Messaging Service
       ├─ Validate thread access (thread_participants lookup)
       ├─ Validate role permissions
       ├─ Persist message to PostgreSQL
       ├─ Emit event to Redis PubSub channel: `org:{org_id}:thread:{thread_id}`
       └─ Return 201 Created to sender
       │
       ▼
[3] Realtime Layer (subscribes to Redis PubSub)
       └─ Push message payload to all connected participants via WebSocket
       │
       ▼
[4] Notification Service (subscribes to Redis PubSub)
       └─ Evaluate each participant's notification preferences
       └─ Dispatch email / push as configured
```

### 9.2 Thread Access Control

Thread visibility is governed by `thread_participants`:

- **Team Threads:** All team members + Owner/Admin are auto-added as participants when the team is created or a member joins
- **Assigned Threads:** Admin explicitly adds Staff External, Vendor, or User role members
- **Direct Threads:** Created by Admin; participants explicitly specified

At query time: `SELECT * FROM messages WHERE thread_id = ? AND org_id = ? AND EXISTS (SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?)`

### 9.3 Message Editing & Deletion

```
Edit Flow:
  PATCH /org/messages/:id
    → Validate: sender_id = current_user AND created_at > (NOW - edit_window)
    → Update messages SET content = ?, edited_at = NOW()
    → Emit edit event to thread channel

Delete Flow (Admin):
  DELETE /org/messages/:id
    → Validate: role = owner/admin
    → UPDATE messages SET deleted_at = NOW(), deleted_by = user_id
    → Content remains in DB (audit); response returns tombstone record
    → Emit delete event to thread channel
```

---

## 10. Notification Architecture

### 10.1 Notification Pipeline

```
Redis PubSub → Notification Service
                     │
                     ├─ Resolve thread participants (excluding sender)
                     │
                     ├─ For each participant:
                     │       ├─ User online? → In-app (WebSocket already handled)
                     │       ├─ Email enabled? → Push to email queue
                     │       └─ Push enabled? → Push to FCM/APNs queue
                     │
                     ├─ Email Queue Worker
                     │       └─ Batch or immediate → SMTP Provider
                     │
                     └─ Push Queue Worker
                             └─ FCM (Android) / APNs (iOS)
```

### 10.2 Notification Preferences

User notification preferences are stored per `(user_id, org_id)`:

```json
{
  "in_app": true,
  "email": "immediate",    // immediate | digest_hourly | digest_daily | disabled
  "push": true
}
```

### 10.3 Reliability & Retry

- Email and push workers implement exponential backoff retry (max 3 attempts)
- Failed deliveries are logged to the `notification_failures` table for monitoring
- In-app notifications are always created in the DB regardless of delivery channel outcome

---

## 11. Infrastructure & Deployment

### 11.1 Cloud Infrastructure (Target: AWS)

```
┌────────────────────────────────────────────────────────────────────┐
│  VPC                                                               │
│                                                                    │
│  ┌─────────────────────────────────────────┐                      │
│  │  Public Subnet                          │                      │
│  │  ┌──────────────┐  ┌────────────────┐  │                      │
│  │  │  ALB         │  │  CloudFront    │  │  ← CDN for static    │
│  │  │  (API / WS)  │  │  (Web Assets)  │  │                      │
│  │  └──────┬───────┘  └────────────────┘  │                      │
│  └─────────┼───────────────────────────────┘                      │
│            │                                                       │
│  ┌─────────▼───────────────────────────────┐                      │
│  │  Private Subnet                         │                      │
│  │  ┌────────────┐  ┌───────────────────┐  │                      │
│  │  │  ECS/EKS   │  │  ECS/EKS          │  │                      │
│  │  │  API Svcs  │  │  WebSocket Svcs   │  │                      │
│  │  └─────┬──────┘  └─────────┬─────────┘  │                      │
│  │        │                   │             │                      │
│  │  ┌─────▼───────────────────▼─────────┐  │                      │
│  │  │  RDS PostgreSQL (Multi-AZ)        │  │                      │
│  │  │  ElastiCache Redis (Cluster Mode) │  │                      │
│  │  └────────────────────────────────── ┘  │                      │
│  └─────────────────────────────────────────┘                      │
└────────────────────────────────────────────────────────────────────┘
```

### 11.2 Service Containerization

All services are containerized (Docker) and orchestrated via Kubernetes (EKS) or ECS Fargate:

| Service | Min Replicas | Max Replicas | Scaling Trigger |
|---------|:------------:|:------------:|-----------------|
| API Gateway | 2 | 10 | CPU > 70% |
| Auth Service | 2 | 6 | CPU > 70% |
| Messaging Service | 2 | 10 | CPU > 70% |
| WebSocket Service | 2 | 20 | Connection count |
| Notification Service | 1 | 5 | Queue depth |

### 11.3 CI/CD Pipeline

```
Developer Push → GitHub
       │
       ▼
GitHub Actions CI:
  ├─ Unit Tests
  ├─ Integration Tests (including tenant isolation tests)
  ├─ Security Scan (SAST)
  └─ Docker Build + Push to ECR
       │
       ▼
CD (ArgoCD / GitHub Actions):
  ├─ Deploy to Staging
  ├─ Smoke Tests
  └─ Manual Approval → Deploy to Production (Blue/Green)
```

---

## 12. Security Architecture

### 12.1 Encryption

| Layer | Mechanism |
|-------|-----------|
| Data in Transit | TLS 1.2+ for all HTTP/WS connections |
| Data at Rest | AES-256 encryption on RDS; encrypted EBS volumes |
| Message Content | Application-level encryption (AES-256-GCM) per org key |
| Passwords | bcrypt (cost factor ≥ 12) |
| JWT Signing | RS256 (asymmetric) — private key in AWS Secrets Manager |

### 12.2 Network Security

- API Gateway enforces rate limiting: **100 requests/min per user**
- WAF (AWS WAF) in front of ALB for common attack patterns (SQLi, XSS, path traversal)
- VPC security groups: services communicate only on required ports; DB not publicly accessible
- All secrets stored in AWS Secrets Manager; rotated on a 90-day schedule

### 12.3 Audit Logging

All writes to `audit_logs` are:
- Append-only (no UPDATE or DELETE permitted on the table)
- Include: `user_id`, `org_id`, `action`, `resource_type`, `resource_id`, `ip_address`, `timestamp`
- Streamed to a separate S3 bucket (long-term retention, compliance)

### 12.4 Penetration Testing & Compliance

- Annual third-party penetration test
- Quarterly internal security review
- Automated tenant isolation tests run on every CI build

---

## 13. Scalability & Resilience

### 13.1 Scalability Approach

| Concern | Strategy |
|---------|----------|
| Stateless services | All API services are stateless; scale horizontally |
| Session state | JWT (stateless) + Redis for token blacklist |
| WebSocket scaling | Redis PubSub fan-out across multiple WS server instances |
| Database reads | Read replicas for reporting and notification queries |
| Message volume | Partitioned messages table by `org_id` range or hash when needed |

### 13.2 Resilience Patterns

- **Circuit Breaker:** Inter-service calls (e.g., Messaging → Notification) protected with circuit breakers; notification failure does not fail message delivery
- **Retry with Backoff:** All queue workers retry failed jobs with exponential backoff (max 3 attempts)
- **Dead Letter Queues:** Failed email/push jobs moved to DLQ for manual inspection
- **Database:** RDS Multi-AZ for automatic failover; RPO ≤ 1 hour, RTO ≤ 4 hours
- **Health Checks:** All services expose `/health` endpoint; unhealthy instances removed from load balancer rotation automatically

---

## 14. Architecture Decision Records (ADRs)

### ADR-001: Shared Database with Row-Level Isolation (vs. Database-per-Tenant)

**Decision:** Use a single shared PostgreSQL database with `org_id` scoping on all tenant tables.

**Rationale:** At launch scale (≤ 50 organizations), database-per-tenant introduces significant operational overhead (migrations, connection pooling, monitoring) without meaningful security benefit if row-level security is properly enforced. This model is simpler to operate and can be migrated to schema-per-tenant or DB-per-tenant as scale demands.

**Trade-offs:** Noisy neighbor risk on database I/O; mitigated with per-org connection quotas and query timeouts.

---

### ADR-002: Redis PubSub for Realtime Events (vs. Kafka)

**Decision:** Use Redis PubSub for real-time message fan-out to WebSocket clients.

**Rationale:** Redis is already in the stack for caching and token management. At v1 scale, Redis PubSub provides adequate throughput with minimal operational complexity. Kafka would be warranted at significantly higher event volumes or if durable event replay is required.

**Trade-offs:** Redis PubSub is not durable (messages lost if no subscriber). WebSocket reconnects fetch missed messages from the database, mitigating this.

---

### ADR-003: JWT with RS256 (vs. HS256)

**Decision:** Sign JWTs with RS256 (asymmetric RSA keys).

**Rationale:** Allows downstream services to verify tokens using the public key without needing access to the signing secret. This is essential for a microservices architecture where not all services should have the ability to issue tokens.

---

### ADR-004: Soft Delete for Messages

**Decision:** All message deletions are soft deletes (`deleted_at` timestamp) rather than physical row deletion.

**Rationale:** Audit compliance requires message history to be retained. Moderator actions must be traceable. Physical deletion would permanently destroy evidence of communication. Retention period is configurable per organization.

---

*End of Architecture Document*
