# System Design Document
## Internal Communications SaaS Platform

> **Version:** 1.0 | **Status:** Draft | **Date:** February 25, 2026  
> **Authors:** Engineering Team | **Classification:** Internal

---

## Table of Contents

1. [Purpose](#1-purpose)
2. [System Overview](#2-system-overview)
3. [Component Design](#3-component-design)
4. [Data Flow Diagrams](#4-data-flow-diagrams)
5. [API Design](#5-api-design)
6. [Database Design](#6-database-design)
7. [Caching Strategy](#7-caching-strategy)
8. [Real-Time Messaging Design](#8-real-time-messaging-design)
9. [Notification System Design](#9-notification-system-design)
10. [Authentication & Session Design](#10-authentication--session-design)
11. [Multi-Tenancy Design](#11-multi-tenancy-design)
12. [Error Handling Strategy](#12-error-handling-strategy)
13. [Observability Design](#13-observability-design)
14. [Trade-offs & Alternatives Considered](#14-trade-offs--alternatives-considered)

---

## 1. Purpose

This System Design document provides a detailed technical specification of how the Internal Communications SaaS platform is built and how its components interact. It bridges the high-level decisions in the Architecture document with the implementation-level detail needed by engineering teams during development.

---
cloud
## 2. System Overview

### 2.1 System Boundaries

```
╔═══════════════════════════════════════════════════════════════════╗
║                        PLATFORM BOUNDARY                         ║
║                                                                   ║
║  ┌─────────────────┐       ┌─────────────────────────────────┐   ║
║  │   Web Client    │◄─────►│         API Gateway             │   ║
║  │ (React SPA)     │  HTTPS│  Rate Limit · Auth · Routing    │   ║
║  └─────────────────┘       └──────────────┬──────────────────┘   ║
║                                           │                       ║
║              ┌────────────────────────────┼────────────────┐     ║
║              │            │               │                │     ║
║         ┌────▼────┐ ┌─────▼─────┐ ┌──────▼──────┐ ┌───────▼──┐ ║
║         │  Auth   │ │ Messaging │ │   Teams     │ │  Notif.  │ ║
║         │ Service │ │  Service  │ │   Service   │ │  Service │ ║
║         └────┬────┘ └─────┬─────┘ └─────────────┘ └───────┬──┘ ║
║              │            │                                 │     ║
║         ┌────▼────────────▼─────────────────────────────────▼──┐ ║
║         │              DATA LAYER                               │ ║
║         │  PostgreSQL · Redis · (S3 - Phase 2)                 │ ║
║         └───────────────────────────────────────────────────────┘ ║
║                                                                   ║
║  ┌────────────────────────┐                                       ║
║  │   Realtime Service     │  ◄── Redis PubSub fan-out            ║
║  │   (WebSocket / WS)     │  ──► Connected Web Clients           ║
║  └────────────────────────┘                                       ║
╚═══════════════════════════════════════════════════════════════════╝

   External:  [SMTP Provider]  [FCM / APNs]
```

### 2.2 Technology Stack Summary

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | React + TypeScript + Vite | React 18+ |
| HTTP API | Node.js + Express (TypeScript) | Node 20 LTS |
| WebSocket | Socket.io (Node.js) | 4.x |
| ORM | Prisma | 5.x |
| Database | PostgreSQL | 15+ |
| Cache / PubSub | Redis | 7+ |
| Auth Tokens | JWT (RS256) | — |
| Email | Nodemailer + SendGrid | — |
| Container | Docker | 24+ |
| Orchestration | AWS ECS Fargate | — |
| CI/CD | GitHub Actions | — |

---

## 3. Component Design

### 3.1 API Gateway

The API Gateway is the single entry point for all client HTTP and WebSocket traffic.

**Responsibilities:**
- TLS termination
- HTTP → HTTPS redirect enforcement
- JWT pre-validation (signature + expiry check only; role enforcement is downstream)
- Rate limiting: sliding window, 100 requests/min per `user_id`
- Request routing to downstream services
- Request/response logging (structured JSON, no PII in logs)
- CORS enforcement (allowlist of known client origins only)

**Does NOT do:**
- Business logic
- Database access
- Role-based authorization decisions

**Implementation:** NGINX reverse proxy with Lua-based rate limiting, or Express middleware layer acting as a BFF (Backend for Frontend).

---

### 3.2 Auth Service

**Base Path:** `/auth/*`

**Responsibilities:**
- User registration (via invitation token only)
- Login: credential validation → JWT issuance + refresh token
- Token refresh
- Logout: blacklist refresh token in Redis
- Invitation lifecycle: generate, send, accept, cancel
- Password management (reset flow - Phase 2)

**Key Design Decisions:**
- Passwords stored as `bcrypt` hashes (cost factor 12+)
- JWTs are signed with RS256; private key stored in AWS Secrets Manager
- JWT payload includes all org memberships to avoid per-request DB lookups for org-role resolution
- Refresh tokens are opaque, stored in Redis with TTL = 7 days; blacklisted on logout

**Token Payload:**
```json
{
  "sub": "user_uuid",
  "email": "user@org.com",
  "orgs": [
    { "org_id": "org_uuid_a", "role": "staff_internal" },
    { "org_id": "org_uuid_b", "role": "vendor" }
  ],
  "iat": 1709000000,
  "exp": 1709000900
}
```

---

### 3.3 Messaging Service

**Base Path:** `/org/threads/*`, `/org/messages/*`

**Responsibilities:**
- Thread CRUD
- Message CRUD (create, edit, soft delete)
- Thread participant management
- Message visibility enforcement
- Real-time event emission (to Redis PubSub on message actions)
- Thread pagination

**Key Design Decisions:**

*Thread Access Check Pattern:*
```
Request: GET /org/threads/:thread_id/messages
  1. Verify JWT + org context
  2. Verify thread.org_id = active org (tenant isolation)
  3. Check thread_participants: user_id must be present
  4. If all pass → return paginated messages
  5. Any fail → 403 Forbidden
```

*Message Pagination:*
- Cursor-based pagination using `created_at + message_id` composite cursor
- Page size: 50 messages per request (configurable per org up to 100)
- Cursor direction: newest-first by default (for initial load); oldest-first supported for history traversal

*Event Emission on Message Create:*
```javascript
// After DB write succeeds
await redis.publish(
  `org:${org_id}:thread:${thread_id}`,
  JSON.stringify({
    event: 'message.new',
    thread_id,
    message: { id, sender, content, created_at }
  })
)
```

---

### 3.4 Teams Service

**Base Path:** `/org/teams/*`

**Responsibilities:**
- Team CRUD (create, update, delete)
- Team membership management (add, remove members)
- Team member lookup (used by Messaging Service for thread participant auto-population)

**Key Design Decision:**
When a user joins a team, the Teams Service notifies the Messaging Service (via direct call or event) to add the new member to all active team threads as a participant. Conversely, when a user is removed from a team, they are removed from team thread participant lists.

---

### 3.5 Notification Service

**Responsibilities:**
- Subscribe to Redis PubSub channels for message events
- Resolve which users need to be notified (thread participants minus sender)
- Evaluate each user's notification preferences
- Dispatch in-app notification record (always written to DB)
- Queue email notification (if user offline and email enabled)
- Queue push notification (Phase 2)

**Worker Design:**
```
Redis Subscriber
       │
       ▼
Event Processor
       ├─ Fetch thread_participants (batch query)
       ├─ Filter out sender
       ├─ For each recipient:
       │       ├─ Write notification record to DB
       │       ├─ Is user connected (check Redis presence key)?
       │       │     YES → in-app already handled by Realtime Service
       │       │     NO  → push to email_queue
       │       └─ Push enabled? → push to push_queue (Phase 2)
       │
       ├─ Email Worker (processes email_queue)
       │       └─ Nodemailer + SendGrid
       │
       └─ Push Worker (Phase 2)
               └─ FCM / APNs
```

**User Online Detection:**
When a user establishes a WebSocket connection, the Realtime Service sets a Redis key:
`presence:{org_id}:{user_id}` with TTL = 30 seconds (refreshed on heartbeat).

The Notification Service checks this key to determine if in-app delivery is already covered.

---

### 3.6 Realtime Service (WebSocket)

**Technology:** Node.js + Socket.io + Redis Adapter (for multi-node scaling)

**Connection Flow:**
```
Client connects via WSS
       │
       ▼
Socket.io handshake
       │
       ▼
Auth event: { token, org_id }
       ├─ Validate JWT
       ├─ Validate org_id is in JWT orgs
       ├─ Join socket.io room: `org:{org_id}:user:{user_id}`
       └─ Set Redis presence key

Client joins thread:
  join_thread event: { thread_id }
       ├─ Verify user is thread_participant
       └─ Join room: `org:{org_id}:thread:{thread_id}`

On message.new event from Redis PubSub:
       └─ Emit to room `org:{org_id}:thread:{thread_id}`
```

**Multi-Node Scaling:**
All WebSocket nodes are connected via `@socket.io/redis-adapter`. A message published to Redis is received by all WS server instances and emitted to locally connected room members. This ensures delivery regardless of which server the client is connected to.

---

### 3.7 Web Client

**Technology:** React 18 + TypeScript + Vite

**Key Design Principles:**
- Org context is always maintained in a React Context provider
- API calls include `X-Org-Id` header injected by an Axios interceptor
- WebSocket connection managed by a singleton service with reconnect logic
- Role-based UI rendering: components check active role before rendering sensitive controls (e.g., "Delete" button only rendered for Admin)
- **Note:** Client-side role checks are UX only — all enforcement is server-side

**State Management:**
- React Query (TanStack Query) for server state (messages, threads, teams)
- React Context for session state (user, active org, role)
- No Redux; keep state local to components where possible

---

## 4. Data Flow Diagrams

### 4.1 User Login & Org Selection

```
Browser                Auth Service         PostgreSQL          Redis
   │                       │                    │                 │
   │── POST /auth/login ──►│                    │                 │
   │                       │── SELECT user ────►│                 │
   │                       │◄── user record ────│                 │
   │                       │── bcrypt compare   │                 │
   │                       │── SELECT memberships ──────────────►│
   │                       │◄── memberships ─────────────────────│
   │                       │── sign JWT (RS256) │                 │
   │                       │── store refresh ───────────────────►│
   │◄── { jwt, refresh } ──│                    │                 │
   │                       │                    │                 │
   │── [UI: select org] ──►│                    │                 │
   │── GET /auth/me ──────►│                    │                 │
   │◄── { user, orgs } ────│                    │                 │
```

### 4.2 Send Message (Real-Time Delivery)

```
Browser         API GW      Messaging Svc   PostgreSQL   Redis        WS Service   Recipient Browser
   │               │               │             │          │               │               │
   │─ POST message►│               │             │          │               │               │
   │               │─ validate JWT►│             │          │               │               │
   │               │               │─ check participant ──►│               │               │
   │               │               │◄── confirmed ─────────│               │               │
   │               │               │─ INSERT message ─────►│               │               │
   │               │               │◄── message record ────│               │               │
   │               │               │─ PUBLISH event ───────────────────────►│               │
   │◄── 201 Created│               │             │          │               │─ emit to room►│
   │               │               │             │          │               │               │
   │               │               │             │          │ (Notif. Svc subscribes separately)
```

### 4.3 Admin Deletes a Message

```
Admin Browser      Messaging Svc      PostgreSQL       Redis       All Participants
      │                  │                 │              │               │
      │─ DELETE /msg ───►│                 │              │               │
      │                  │─ verify admin role             │               │
      │                  │─ UPDATE deleted_at ───────────►│               │
      │                  │◄── ok ─────────────────────────│               │
      │                  │─ PUBLISH message.deleted ──────►──────────────►│
      │◄── 200 OK ───────│                 │              │               │
      │                  │                 │              │         [tombstone shown]
```

### 4.4 Organization Deactivation

```
Super Admin     Auth Service      Messaging Svc     PostgreSQL      Redis
     │               │                  │               │              │
     │─ POST /deactivate ──────────────►│               │              │
     │               │                  │─ UPDATE org status ─────────►│
     │               │                  │◄── ok ─────────────────────── │
     │               │◄─ org deactivated│               │              │
     │               │─ invalidate all sessions for org ──────────────►│
     │◄── 200 OK ────│                  │               │              │
     │               │                  │     [all org users get 401 on next request]
```

---

## 5. API Design

### 5.1 API Conventions

- **Base URL:** `https://api.platform.com/v1`
- **Auth:** `Authorization: Bearer <jwt>` on all authenticated endpoints
- **Tenant Context:** `X-Org-Id: <org_uuid>` header required on all org-scoped endpoints
- **Content-Type:** `application/json`
- **Pagination:** Cursor-based using `?cursor=<base64_cursor>&limit=50`
- **Error Format:**

```json
{
  "error": {
    "code": "THREAD_ACCESS_DENIED",
    "message": "You do not have access to this thread.",
    "request_id": "req_abc123"
  }
}
```

### 5.2 Standard HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | Success (GET, PATCH, DELETE) |
| 201 | Created (POST) |
| 400 | Bad Request — invalid input |
| 401 | Unauthorized — missing or invalid token |
| 403 | Forbidden — valid token but insufficient permissions |
| 404 | Not Found |
| 409 | Conflict — e.g., duplicate invitation |
| 422 | Unprocessable Entity — business logic violation |
| 429 | Too Many Requests — rate limit exceeded |
| 500 | Internal Server Error |

### 5.3 Key Request/Response Schemas

#### POST `/auth/login`
```json
// Request
{
  "email": "user@example.com",
  "password": "secret"
}

// Response 200
{
  "token": "<jwt>",
  "refresh_token": "<opaque>",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "display_name": "User Name"
  },
  "orgs": [
    { "org_id": "uuid", "org_name": "Acme Corp", "role": "staff_internal" }
  ]
}
```

#### POST `/org/threads/:id/messages`
```json
// Request
{ "content": "Hello team, any updates on the project?" }

// Response 201
{
  "id": "msg_uuid",
  "thread_id": "thread_uuid",
  "sender": { "id": "user_uuid", "display_name": "Sam" },
  "content": "Hello team, any updates on the project?",
  "created_at": "2026-02-25T10:00:00Z",
  "edited_at": null,
  "deleted_at": null
}
```

#### GET `/org/threads/:id/messages`
```json
// Response 200
{
  "messages": [
    {
      "id": "msg_uuid",
      "sender": { "id": "uuid", "display_name": "Sam" },
      "content": "Hello team!",
      "created_at": "2026-02-25T10:00:00Z",
      "edited_at": null,
      "is_deleted": false
    }
  ],
  "pagination": {
    "next_cursor": "base64encodedcursor==",
    "has_more": true
  }
}
```

---

## 6. Database Design

### 6.1 Core Schema Relationships

```
organizations
    │  1:1
    ├──── org_settings
    │
    │  1:N
    ├──── org_memberships ──────── users (N:M via membership)
    │
    │  1:N
    ├──── teams
    │         │  N:M
    │         └──── team_memberships ──── users
    │
    │  1:N
    └──── threads
              │
              ├──── thread_participants ──── users (N:M)
              │
              └──── messages
                        └──── (soft-deletes: deleted_at, deleted_by)
```

### 6.2 Critical Query Patterns & Indexes

**Load a thread's messages (most common query):**
```sql
SELECT m.*
FROM messages m
JOIN thread_participants tp ON tp.thread_id = m.thread_id AND tp.user_id = $user_id
WHERE m.thread_id = $thread_id
  AND m.org_id = $org_id           -- isolation guard
  AND m.deleted_at IS NULL
ORDER BY m.created_at DESC
LIMIT 50;

-- Index: CREATE INDEX idx_messages_thread ON messages(org_id, thread_id, created_at DESC);
```

**List accessible threads for a user:**
```sql
SELECT t.*, m.content AS last_message_preview
FROM threads t
JOIN thread_participants tp ON tp.thread_id = t.id AND tp.user_id = $user_id
LEFT JOIN LATERAL (
  SELECT content FROM messages
  WHERE thread_id = t.id AND deleted_at IS NULL
  ORDER BY created_at DESC LIMIT 1
) m ON true
WHERE t.org_id = $org_id
  AND t.status = 'active'
ORDER BY COALESCE(m.created_at, t.created_at) DESC;
```

**Check user's role in org (hot path — cached in JWT):**
```sql
SELECT role, status
FROM org_memberships
WHERE user_id = $user_id AND org_id = $org_id;

-- Index: UNIQUE INDEX on (user_id, org_id)
```

### 6.3 Partitioning Strategy (Future Scale)

When the `messages` table grows beyond ~100M rows, partition by `org_id` hash:

```sql
CREATE TABLE messages (...)
PARTITION BY HASH (org_id);

CREATE TABLE messages_p0 PARTITION OF messages
  FOR VALUES WITH (MODULUS 4, REMAINDER 0);
-- (repeat for p1, p2, p3)
```

This keeps large-tenant data co-located and prevents small tenants from impacting each other's query plans.

---

## 7. Caching Strategy

### 7.1 Redis Key Design

| Key Pattern | Type | TTL | Purpose |
|-------------|------|-----|---------|
| `session:refresh:{token}` | String (user_id) | 7 days | Refresh token store |
| `blacklist:refresh:{token}` | String | 7 days | Logged-out tokens |
| `presence:{org_id}:{user_id}` | String | 30s (refresh on heartbeat) | Online status |
| `org:{org_id}:thread:{thread_id}` | PubSub channel | — | Realtime events |
| `rate:{user_id}` | Sorted Set | 60s sliding window | Rate limiting |

### 7.2 What is NOT Cached

- Message content — always fetched fresh from PostgreSQL
- Role/permission data — embedded in JWT (short-lived token handles freshness)
- Thread participant lists — queried at access time for correctness

### 7.3 Cache Invalidation

- Refresh token blacklisted immediately on logout; TTL matches original token TTL
- Presence key refreshed every 15 seconds by WebSocket heartbeat; auto-expires if connection drops
- No application-level cache for messages/threads to avoid stale access control decisions

---

## 8. Real-Time Messaging Design

### 8.1 WebSocket Protocol

**Transport:** WSS (WebSocket over TLS)  
**Library:** Socket.io 4.x with Redis adapter  
**Fallback:** Socket.io long-polling (automatic)

### 8.2 Connection State Machine

```
DISCONNECTED
     │
     │ connect()
     ▼
CONNECTED (unauthenticated)
     │
     │ emit('auth', { token, org_id })
     ▼
AUTHENTICATED
     │
     │ emit('join_thread', { thread_id })
     ▼
SUBSCRIBED TO THREAD(S)
     │
     │ server emit('message.new', ...)
     ▼
RECEIVING EVENTS
     │
     │ disconnect / network failure
     ▼
RECONNECTING (Socket.io auto-retry with exponential backoff)
     │
     │ reconnect success → re-auth → re-subscribe
     ▼
AUTHENTICATED (resumed)
```

### 8.3 Missed Message Recovery

When a client reconnects after a network interruption:
1. Client stores the `id` of the last received message per thread
2. On re-subscription to a thread, client sends `last_message_id`
3. Server queries messages with `created_at > last_message.created_at` and delivers missed messages

```javascript
// Client
socket.emit('join_thread', {
  thread_id: 'abc',
  since_message_id: 'last-seen-id'
});

// Server response
socket.emit('message.history', {
  thread_id: 'abc',
  messages: [ /* missed messages */ ]
});
```

### 8.4 WebSocket Room Design

```
Rooms:
  org:{org_id}:user:{user_id}     ← for user-specific events (notifications)
  org:{org_id}:thread:{thread_id} ← for thread message events
```

Each authenticated connection joins its user room automatically. Thread rooms are joined explicitly via `join_thread`.

---

## 9. Notification System Design

### 9.1 In-App Notification Flow

```
1. Message created in Messaging Service
2. Redis PUBLISH to org:thread channel
3. Notification Service receives event
4. Resolves thread_participants (excludes sender)
5. For each recipient:
     a. INSERT INTO notifications (user_id, org_id, type='message', reference_id=thread_id)
     b. Check presence key for online status
     c. If offline: queue email notification
6. Realtime Service (separately) emits message.new to thread room
7. When recipient reconnects: GET /org/notifications returns unread count + list
```

### 9.2 Email Notification Template

**Subject:** `New message in [Thread Name] — [Org Name]`

**Body:**
```
[Sender Display Name] sent a message in [Thread Name]:

"[First 200 characters of message content]..."

View conversation → [Deep Link URL]

---
Notification preferences · Unsubscribe
```

### 9.3 Notification Deduplication

If multiple messages arrive in a short window (< 5 minutes) for the same thread while the user is offline, batch them into a single email:

```
[Sender A] and [Sender B] sent 3 messages in [Thread Name]

View conversation → [Deep Link URL]
```

This prevents inbox flooding for active threads.

---

## 10. Authentication & Session Design

### 10.1 Token Lifecycle

```
Login
  ├─ JWT (access token) — 15 minutes — stored in memory (not localStorage)
  └─ Refresh Token — 7 days — stored in httpOnly cookie

Access token expired:
  └─ POST /auth/refresh with cookie refresh token
        ├─ Valid → new JWT issued
        └─ Invalid/expired → logout, redirect to login

Logout:
  └─ Refresh token added to Redis blacklist
```

### 10.2 Security Notes

- **JWTs stored in memory only** (not localStorage or sessionStorage) to prevent XSS token theft
- **Refresh token in httpOnly, Secure, SameSite=Strict cookie** to prevent CSRF and JS access
- **Short JWT TTL (15 min)** ensures role changes propagate quickly without DB lookup per request
- **On role change:** the affected user's JWT becomes stale after max 15 minutes; next token refresh will reflect new role

### 10.3 Role Change Propagation

When an Admin changes a user's role:
1. DB is updated immediately
2. Optionally: Admin-triggered session invalidation (delete Redis refresh token) for immediate effect
3. Otherwise: new role takes effect on next JWT refresh (max 15 min delay)
4. Frontend fetches updated membership on next `/auth/me` call

---

## 11. Multi-Tenancy Design

### 11.1 Tenant Isolation Layers

```
Layer 1 — Network / Gateway
  └─ X-Org-Id header required; requests without valid org context rejected at gateway

Layer 2 — JWT Claim Validation
  └─ Middleware verifies org_id in X-Org-Id exists in JWT orgs array
  └─ Extracts role for the active org

Layer 3 — ORM / Query Scoping
  └─ Prisma middleware automatically appends WHERE org_id = <active_org_id>
     to all queries on tenant-scoped models
  └─ No query against a tenant-scoped model can execute without org context

Layer 4 — Application Logic
  └─ Any resource fetched without the org_id matching is treated as Not Found (404)
  └─ Thread access additionally checked via thread_participants
```

### 11.2 ORM Tenant Middleware (Prisma Example)

```typescript
// Prisma middleware: auto-scope all queries to active org
prisma.$use(async (params, next) => {
  const tenantModels = ['Thread', 'Message', 'Team', 'Notification'];
  
  if (tenantModels.includes(params.model)) {
    if (params.action === 'findMany' || params.action === 'findFirst') {
      params.args.where = {
        ...params.args.where,
        org_id: context.org_id  // injected from request context
      };
    }
    if (params.action === 'create') {
      // Ensure org_id is always set on create
      if (params.args.data.org_id !== context.org_id) {
        throw new Error('Cross-tenant write attempt blocked');
      }
    }
  }
  
  return next(params);
});
```

### 11.3 Tenant Isolation Test Suite

Required automated tests (must run on every CI build):

```
TENANT ISOLATION TESTS:
  ✓ User in Org A cannot read messages from Org B via direct ID
  ✓ User in Org A cannot list threads from Org B via header manipulation
  ✓ User in Org A cannot invite users to Org B
  ✓ Super Admin API returns 403 when accessed with org-level JWT
  ✓ Deactivated org returns 401 for all member requests
  ✓ Forged X-Org-Id not in JWT orgs → 403
```

---

## 12. Error Handling Strategy

### 12.1 Error Classification

| Type | HTTP Code | Behavior |
|------|-----------|----------|
| Input validation failure | 400 | Return field-level errors |
| Authentication failure | 401 | Return error, clear session |
| Authorization failure | 403 | Return error (no detail leak) |
| Resource not found | 404 | Return generic not found |
| Business rule violation | 422 | Return descriptive error |
| Rate limit exceeded | 429 | Return with `Retry-After` header |
| Unexpected server error | 500 | Log full error server-side; return generic message to client |

### 12.2 Error Response Format

```json
{
  "error": {
    "code": "MESSAGE_EDIT_WINDOW_EXPIRED",
    "message": "Messages can only be edited within 15 minutes of sending.",
    "request_id": "req_abc123xyz"
  }
}
```

**Note:** `request_id` is always included so support can trace issues in logs. Stack traces and internal errors are **never** exposed in API responses.

### 12.3 Downstream Service Failure Handling

| Failing Service | Impact | Behavior |
|----------------|--------|----------|
| Messaging Service unavailable | Cannot send/receive messages | Circuit breaker; 503 returned to client |
| Notification Service unavailable | Notifications delayed | Message delivery succeeds; notifications queued for retry |
| Redis unavailable | Real-time delivery degraded | Fall back to polling; email notifications queue |
| SMTP provider unavailable | Email notifications fail | Retry queue (3 attempts, exp. backoff); failure logged |

---

## 13. Observability Design

### 13.1 Logging

**Format:** Structured JSON logs (no unstructured printf-style)

**Required fields on every log entry:**
```json
{
  "timestamp": "ISO-8601",
  "level": "info|warn|error",
  "service": "messaging-service",
  "request_id": "req_abc123",
  "user_id": "uuid",       // when available
  "org_id": "uuid",        // when available
  "message": "...",
  "duration_ms": 45        // for request logs
}
```

**Sensitive data never logged:** message content, passwords, full JWTs, PII beyond user_id

### 13.2 Metrics (Key Signals)

| Metric | Alert Threshold |
|--------|----------------|
| API error rate (5xx) | > 1% over 5 min |
| Message delivery p99 latency | > 1000ms |
| WebSocket connection failures | > 5% per minute |
| DB connection pool saturation | > 80% |
| Email delivery failure rate | > 5% |
| Redis memory usage | > 75% |

### 13.3 Tracing

Distributed tracing via OpenTelemetry. Every request carries a `trace_id` propagated across all service calls. Key spans:
- API Gateway → Service routing
- Auth token validation
- Database query execution
- Redis PubSub publish/receive
- External service calls (SMTP, push)

### 13.4 Alerting

- **P1 (page immediately):** DB failover triggered, > 2% 5xx rate, tenant isolation test failure in prod
- **P2 (notify within 15 min):** Latency degradation, email delivery failures > 10%, memory > 85%
- **P3 (notify next business day):** Non-critical warnings, slow queries

---

## 14. Trade-offs & Alternatives Considered

### 14.1 Shared DB vs. DB-per-Tenant

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| Shared DB + row-level isolation | Simple ops, low cost, easy migrations | Noisy neighbor risk, harder isolation proof | **Chosen** |
| Schema-per-tenant | Cleaner isolation, easier GDPR deletion | Migration complexity multiplied by tenant count | Deferred to scale |
| DB-per-tenant | Maximum isolation | Extreme ops overhead, expensive, connection pool explosion | Not for v1 |

### 14.2 REST vs. GraphQL

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| REST | Simple, cacheable, well-understood, easy auth | Over-fetching for complex UI views | **Chosen** |
| GraphQL | Flexible queries, single endpoint | Complex auth (field-level), harder rate limiting, overkill for v1 | Deferred |

### 14.3 WebSocket vs. Server-Sent Events (SSE)

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| WebSocket + Socket.io | Full-duplex, typing indicators, presence | More complex server, connection state | **Chosen** |
| SSE | Simpler server-side, HTTP/2 multiplexed | Unidirectional only (server → client) | Insufficient for future features |

### 14.4 Redis PubSub vs. Kafka

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| Redis PubSub | Already in stack, simple, low latency | Not durable, no replay | **Chosen for v1** |
| Kafka | Durable, replayable, high throughput | New infrastructure, operational complexity | Phase 2 if event volume warrants |

---

*End of System Design Document*
