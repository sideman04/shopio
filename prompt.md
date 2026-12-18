# RAGIZE MARKETPLACE — PROJECT DEVELOPMENT GUIDE

## 1. PROJECT OVERVIEW

Ragize is an e-commerce marketplace built using:

- Frontend: React, TypeScript, Tailwind CSS, Vite.
- Backend: PHP.
- Database: MariaDB / MySQL.
- Hosting: cPanel.
- Repository: GitHub.
- Deployment: GitHub Actions.
- Environments: Staging and Production.

This document defines the authoritative development locations and rules that every developer and AI coding agent MUST follow.

These instructions take priority when deciding where to implement new features, fix bugs, or modify existing functionality.

---

## 2. AUTHORITATIVE PROJECT DIRECTORIES

### BACKEND — MANDATORY DEVELOPMENT LOCATION

**The authoritative backend source directory is:**

`production/backend-production/`

ALL backend development must take place inside this directory.

This includes:

- PHP API development.
- Controllers.
- Models and repositories.
- Services.
- Middleware.
- Authentication and authorization.
- API routes.
- Payment integrations.
- HarakaPay integration.
- Order management.
- Database-related backend logic.
- Backend configuration templates.
- Backend tests.
- Backend dependencies, following the existing Composer setup.

IMPORTANT:

Do not create or maintain a separate backend implementation in another directory.

### PROHIBITED BACKEND DEVELOPMENT LOCATION

`ragize_backend/`

This directory is NOT the authorized backend development target for new features or modifications.

Do not:

- Implement new API endpoints there.
- Create new controllers there.
- Add payment integrations there.
- Modify existing backend business logic there.
- Copy backend implementations there.
- Treat it as the authoritative backend source.

If this directory exists, inspect its contents only when necessary for auditing or recovery.

Do not delete it or modify it without explicit authorization.

### FRONTEND — EXISTING SOURCE LOCATION

The existing frontend source code is already correctly organized.

Continue developing inside the existing React/Vite frontend source structure.

Before creating or modifying frontend files:

1. Inspect the existing frontend directory structure.
2. Identify the actual source files.
3. Follow existing routing and component conventions.
4. Reuse existing design components and utilities.
5. Do not create a second frontend application.
6. Do not modify generated production frontend artifacts as a substitute for editing frontend source code.

Do not relocate the frontend or introduce another frontend project.

---

## 3. DEVELOPMENT AND DEPLOYMENT WORKFLOW

Ragize follows a controlled development-to-staging-to-production workflow.

The expected workflow is:

1. Developer modifies the authoritative backend and/or frontend source.
2. Changes are committed to the development branch.
3. Changes are pushed to GitHub.
4. GitHub Actions performs the configured build and deployment process.
5. Changes are deployed to staging.
6. Staging functionality is tested.
7. A Pull Request is reviewed and merged according to the existing repository workflow.
8. Production deployment requires the configured approval process.
9. Production deployment happens only after authorized approval.

Never bypass this workflow.

Never deploy directly to production.

Never modify production server files manually as a replacement for the repository deployment process.

Before changing deployment scripts or GitHub Actions workflows, inspect the existing implementation and understand its behavior.

---

## 4. DATABASE DEVELOPMENT RULES

The existing database architecture must be preserved.

Before introducing database changes:

- Inspect existing SQL schemas.
- Inspect existing migrations.
- Inspect existing tables and relationships.
- Inspect foreign keys and indexes.
- Inspect triggers, views, functions and stored procedures.
- Check existing migration bookkeeping.
- Understand existing business constraints.

All new database changes must follow the existing migration conventions.

Mandatory rules:

1. Never drop existing tables to implement a new feature.
2. Never overwrite existing migrations.
3. Never introduce duplicate tables without architectural justification.
4. Never assume a table does not exist without inspecting the schema.
5. Use backward-compatible migrations wherever possible.
6. Preserve existing customer, seller, order and transaction records.
7. Provide rollback or recovery considerations for schema changes.

Never run destructive SQL against staging or production without explicit approval.

---

## 5. EXISTING SYSTEMS MUST BE PRESERVED

Ragize already contains established application functionality.

Every new implementation must integrate with the existing architecture.

Important systems include:

- Customer authentication.
- Seller authentication.
- Admin authentication.
- Email verification.
- Customer accounts.
- Seller accounts.
- Product catalog.
- Categories.
- Shopping cart.
- Checkout.
- Orders.
- Shipping.
- Inventory.
- Discounts.
- Seller management.
- Admin management.
- Notifications.
- Reviews and ratings.

Do not rewrite existing systems simply to make a new feature easier to implement.

Do not introduce duplicate business logic.

---

## 6. AI CODING AGENT RULES

Every AI agent working on this repository must follow these rules:

### Before implementation

1. Read this README.md.
2. Inspect the repository structure.
3. Identify the authoritative source directories.
4. Inspect relevant existing files.
5. Understand the current implementation.
6. Produce a concise implementation plan.

### During implementation

1. Modify the correct source files only.
2. Preserve existing business logic.
3. Follow existing coding conventions.
4. Avoid unnecessary refactoring.
5. Do not duplicate existing functionality.
6. Do not introduce unrelated changes.
7. Do not modify production deployment configuration without authorization.
8. Never expose secrets or credentials.
9. Never invent API capabilities or provider behavior.

### After implementation

1. Inspect all modified files.
2. Run relevant backend tests.
3. Run frontend TypeScript checks.
4. Run frontend production builds.
5. Inspect database migration changes.
6. Review Git diff.
7. Report all created, modified and deleted files.
8. Report actual test results.
9. Identify unresolved issues.

If the correct implementation location is unclear, STOP and request clarification.

---

## 7. HARAKAPAY PAYMENT INTEGRATION RULE

For the HarakaPay integration and any future payment provider:

- PHP implementation MUST be developed inside `production/backend-production/`.
- React payment UI MUST be implemented inside the existing frontend source.
- Database changes MUST follow the existing migration architecture.
- Payment credentials MUST remain on the backend.
- Payment verification MUST be performed server-side.
- Payment status MUST never be trusted from the frontend.
- Webhook processing MUST be secure and idempotent.
- Existing checkout and order management MUST remain functional.

Do not create another backend project for payment processing.

---

## 8. GIT AND FILE SAFETY

Before making changes:

`git status --short`

Before committing:

`git diff --stat`

`git diff --check`

`git diff`

Never use destructive Git commands such as:

- `git reset --hard`
- `git clean -fd`

unless explicitly authorized after a reviewed recovery plan.

Preserve unrelated existing modifications.

Never commit:

- `.env` files.
- API keys.
- Passwords.
- Private certificates.
- Database credentials.
- Production secrets.

---

## 9. FINAL AUTHORITY

The authoritative backend development directory is:

`production/backend-production/`

The existing frontend source directory remains the authorized frontend development location.

No AI agent or developer may independently create a replacement backend or frontend project.

Every implementation must preserve the existing Ragize architecture, Git workflow, database integrity, staging environment and production deployment controls.

**PROJECT RULE: Modify the correct source, preserve existing functionality, test on staging, and deploy to production only through the authorized workflow.**