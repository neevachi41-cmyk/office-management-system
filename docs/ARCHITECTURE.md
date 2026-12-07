# OMS System Architecture & ER Diagram

## 1. High-Level System Architecture

```mermaid
flowchart LR
  Web["React Web App (Vite + Tailwind)"] -->|HTTPS / Cookies| Nginx["Nginx Reverse Proxy"]
  Mobile["React Native Expo App (iOS & Android)"] -->|HTTPS / Bearer JWT| Nginx
  Nginx -->|/api/v1 & /socket.io| API["NestJS Modular Monolith API"]
  API -->|Prisma ORM| PG["PostgreSQL"]
  API -->|Cache & Locks| Redis["Redis"]
  API -->|Jobs & Schedules| BullMQ["BullMQ Workers & Scheduler"]
  BullMQ -->|SMTP / SES| Email["Email Provider"]
  BullMQ -->|Cloud API| WhatsApp["WhatsApp Business API"]
  BullMQ -->|FCM / Expo| Push["Push Notifications"]
  API -->|Pre-signed URLs| S3["S3-Compatible Storage"]
```

## 2. Database Entity-Relationship Diagram

```mermaid
erDiagram
  COMPANIES ||--o{ USERS : employs
  COMPANIES ||--o{ TASKS : owns
  COMPANIES ||--o{ ACTIVITY_LOGS : records
  USERS ||--o{ USERS : "supervises (parent_id)"
  USERS ||--o{ TASKS : "creates / assigned_to"
  USERS ||--o{ REFRESH_TOKENS : holds
  USERS ||--o{ DEVICE_TOKENS : registers
  USERS ||--|| NOTIFICATION_PREFERENCES : configures
  USERS ||--o{ NOTIFICATIONS : receives
  TASKS ||--o{ TASK_LINKS : has
  TASKS ||--o{ TASK_UPDATES : logs
  TASKS ||--o{ TASK_CHECKLISTS : contains
  TASKS ||--o{ ATTACHMENTS : stores
  TASKS ||--o{ REMINDERS : schedules
```

## 3. Role Hierarchy & Notification Isolation

- **Admin (`ADMIN`)**: Manages Employees, assigns tasks to Employees, views company-wide dashboard + Employee drill-downs (including Interns & their tasks), receives instant alerts for **Employee** work updates only.
- **Employee (`EMPLOYEE`)**: Manages own Interns, assigns tasks to own Interns, updates Admin-assigned tasks, receives alerts for own tasks AND their Interns' updates/reminders.
- **Intern (`INTERN`)**: Sees only tasks assigned by their Employee, uses the Monthly View Dashboard, submits Drive links for review. Intern updates notify **only** their supervising Employee — **never** the Admin.

## 4. Mobile Build & Store Publishing (Expo EAS)

1. Install EAS CLI and log in:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Configure `apps/mobile/eas.json` and `EXPO_PUBLIC_API_URL` for production.
3. Build Android APK (internal QA) or AAB (Google Play Store):
   ```bash
   cd apps/mobile
   eas build --platform android --profile preview   # APK
   eas build --platform android --profile production # AAB
   ```
4. Build iOS IPA (Apple App Store / TestFlight):
   ```bash
   eas build --platform ios --profile production
   ```
5. Submit to stores:
   ```bash
   eas submit --platform android --latest
   eas submit --platform ios --latest
   ```
