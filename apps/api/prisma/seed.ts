import {
  NotificationChannel,
  NotificationStatus,
  PrismaClient,
  Role,
  TaskLinkType,
  TaskPriority,
  TaskStatus,
  TaskUpdateType,
  UserStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  if (process.env.DEMO_MODE === 'true') {
    console.log(
      'DEMO_MODE=true is enabled in .env — dummy data (1 Admin, 3 Employees, 5 Interns, 30 Tasks) is loaded automatically when you start the API (`pnpm --filter @oms/api dev`). Set DEMO_MODE="false" to seed PostgreSQL.',
    );
    return;
  }

  console.log('Seeding OMS Task Management database...');

  const passwordHash = await bcrypt.hash('Password123!', 10);

  const company = await prisma.company.upsert({
    where: { id: '00000000-0000-4000-8000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Apex Digital Operations Pvt Ltd',
      timezone: 'Asia/Kolkata',
    },
  });

  // 1 Admin
  const admin = await prisma.user.upsert({
    where: { email: 'admin@oms.company' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000010',
      companyId: company.id,
      role: Role.ADMIN,
      name: 'Aarav Mehta (Admin)',
      email: 'admin@oms.company',
      phone: '+919800000001',
      whatsappOptIn: true,
      emailOptIn: true,
      passwordHash,
      department: 'Executive',
      designation: 'Company Head',
      status: UserStatus.ACTIVE,
      twoFactorEnabled: false,
    },
  });

  // 3 Employees
  const emp1 = await prisma.user.upsert({
    where: { email: 'priya.sharma@oms.company' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000021',
      companyId: company.id,
      role: Role.EMPLOYEE,
      parentId: admin.id,
      name: 'Priya Sharma',
      email: 'priya.sharma@oms.company',
      phone: '+919800000011',
      whatsappOptIn: true,
      emailOptIn: true,
      passwordHash,
      department: 'Engineering',
      designation: 'Senior Engineering Lead',
      status: UserStatus.ACTIVE,
    },
  });

  const emp2 = await prisma.user.upsert({
    where: { email: 'rohan.verma@oms.company' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000022',
      companyId: company.id,
      role: Role.EMPLOYEE,
      parentId: admin.id,
      name: 'Rohan Verma',
      email: 'rohan.verma@oms.company',
      phone: '+919800000012',
      whatsappOptIn: true,
      emailOptIn: true,
      passwordHash,
      department: 'Growth & Marketing',
      designation: 'Marketing Manager',
      status: UserStatus.ACTIVE,
    },
  });

  const emp3 = await prisma.user.upsert({
    where: { email: 'neha.kapoor@oms.company' },
    update: {},
    create: {
      id: '00000000-0000-4000-8000-000000000023',
      companyId: company.id,
      role: Role.EMPLOYEE,
      parentId: admin.id,
      name: 'Neha Kapoor',
      email: 'neha.kapoor@oms.company',
      phone: '+919800000013',
      whatsappOptIn: true,
      emailOptIn: true,
      passwordHash,
      department: 'Operations',
      designation: 'Operations Lead',
      status: UserStatus.ACTIVE,
    },
  });

  // 5 Interns (distributed under the 3 employees)
  const internsData = [
    {
      id: '00000000-0000-4000-8000-000000000031',
      parentId: emp1.id,
      name: 'Kabir Joshi',
      email: 'kabir.intern@oms.company',
      phone: '+919800000101',
      department: 'Engineering',
      designation: 'Frontend Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000032',
      parentId: emp1.id,
      name: 'Ananya Nair',
      email: 'ananya.intern@oms.company',
      phone: '+919800000102',
      department: 'Engineering',
      designation: 'Backend Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000033',
      parentId: emp2.id,
      name: 'Dev Patel',
      email: 'dev.intern@oms.company',
      phone: '+919800000103',
      department: 'Growth & Marketing',
      designation: 'Content Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000034',
      parentId: emp2.id,
      name: 'Meera Iyer',
      email: 'meera.intern@oms.company',
      phone: '+919800000104',
      department: 'Growth & Marketing',
      designation: 'SEO Intern',
    },
    {
      id: '00000000-0000-4000-8000-000000000035',
      parentId: emp3.id,
      name: 'Siddharth Rao',
      email: 'siddharth.intern@oms.company',
      phone: '+919800000105',
      department: 'Operations',
      designation: 'Operations Intern',
    },
  ];

  const interns = [];
  for (const i of internsData) {
    const intern = await prisma.user.upsert({
      where: { email: i.email },
      update: {},
      create: {
        ...i,
        companyId: company.id,
        role: Role.INTERN,
        whatsappOptIn: true,
        emailOptIn: true,
        passwordHash,
        status: UserStatus.ACTIVE,
      },
    });
    interns.push(intern);
  }

  // Notification preferences for all users
  const allUsers = [admin, emp1, emp2, emp3, ...interns];
  for (const u of allUsers) {
    await prisma.notificationPreference.upsert({
      where: { userId: u.id },
      update: {},
      create: {
        userId: u.id,
        emailEnabled: true,
        whatsappEnabled: true,
        pushEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      },
    });
  }

  // Generate 30 sample tasks across 3 months (last month, current month, next month)
  const existingTasks = await prisma.task.count({ where: { companyId: company.id } });
  if (existingTasks === 0) {
    const now = new Date();
    const employees = [emp1, emp2, emp3];
    const priorities = [TaskPriority.LOW, TaskPriority.MEDIUM, TaskPriority.HIGH, TaskPriority.URGENT];
    const statuses = [
      TaskStatus.NOT_STARTED,
      TaskStatus.STARTED,
      TaskStatus.IN_PROGRESS,
      TaskStatus.UNDER_REVIEW,
      TaskStatus.COMPLETED,
    ];

    const addDays = (base: Date, days: number) => new Date(base.getTime() + days * 86400000);

    // 12 tasks assigned by Admin -> Employees (across -45 to +35 days)
    for (let idx = 0; idx < 12; idx++) {
      const assignee = employees[idx % employees.length];
      const dayOffset = -40 + idx * 7; // spans ~3 months
      const startDate = addDays(now, dayOffset);
      const deadline = addDays(startDate, 5 + (idx % 4));
      const status = statuses[idx % statuses.length];
      const progressPercent =
        status === TaskStatus.COMPLETED
          ? 100
          : status === TaskStatus.UNDER_REVIEW
            ? 90
            : status === TaskStatus.IN_PROGRESS
              ? 55
              : status === TaskStatus.STARTED
                ? 20
                : 0;

      const task = await prisma.task.create({
        data: {
          companyId: company.id,
          title: `Employee Initiative #${idx + 1}: ${assignee.department} Deliverable`,
          description: `Complete the ${assignee.department} milestone #${idx + 1}. Review all attached Google Drive documentation and update progress daily.`,
          priority: priorities[idx % priorities.length],
          status,
          progressPercent,
          createdBy: admin.id,
          assignedTo: assignee.id,
          startDate,
          deadline,
          startedAt: progressPercent > 0 ? addDays(startDate, 1) : null,
          completedAt: status === TaskStatus.COMPLETED ? addDays(startDate, 4) : null,
          tags: [assignee.department?.toLowerCase() ?? 'general', 'q-milestone'],
          links: {
            create: [
              {
                label: 'Task Brief & Requirements',
                driveUrl: `https://docs.google.com/document/d/emp-brief-${idx + 1}/edit`,
                type: TaskLinkType.DETAILS,
                addedBy: admin.id,
              },
              ...(status === TaskStatus.COMPLETED || status === TaskStatus.UNDER_REVIEW
                ? [
                    {
                      label: 'Final Deliverable Submission',
                      driveUrl: `https://drive.google.com/drive/folders/emp-submit-${idx + 1}`,
                      type: TaskLinkType.SUBMISSION,
                      addedBy: assignee.id,
                    },
                  ]
                : []),
            ],
          },
          checklists: {
            create: [
              { text: 'Review task brief on Google Drive', isDone: progressPercent >= 20 },
              { text: 'Complete implementation & internal QA', isDone: progressPercent >= 70 },
              { text: 'Submit Drive link for review', isDone: status === TaskStatus.COMPLETED },
            ],
          },
          updates: {
            create: [
              {
                userId: assignee.id,
                type: TaskUpdateType.COMMENT,
                message: `Task reviewed by ${assignee.name}; execution underway.`,
              },
            ],
          },
        },
      });

      await prisma.activityLog.create({
        data: {
          companyId: company.id,
          userId: admin.id,
          action: 'TASK_CREATED',
          entityType: 'TASK',
          entityId: task.id,
          after: { title: task.title, assignedTo: assignee.email, status },
        },
      });
    }

    // 18 tasks assigned by Employees -> their own Interns (across 3 months)
    for (let idx = 0; idx < 18; idx++) {
      const intern = interns[idx % interns.length];
      const creatorId = intern.parentId!;
      const dayOffset = -45 + idx * 5; // spans previous, current, and next month
      const startDate = addDays(now, dayOffset);
      const deadline = addDays(startDate, 3 + (idx % 5));
      const status = statuses[(idx + 1) % statuses.length];
      const progressPercent =
        status === TaskStatus.COMPLETED
          ? 100
          : status === TaskStatus.UNDER_REVIEW
            ? 95
            : status === TaskStatus.IN_PROGRESS
              ? 60
              : status === TaskStatus.STARTED
                ? 25
                : 0;

      const task = await prisma.task.create({
        data: {
          companyId: company.id,
          title: `Intern Assignment #${idx + 1}: ${intern.designation} Sprint`,
          description: `Execute sprint deliverable #${idx + 1} for ${intern.name}. Open the Task Details Google Drive doc for templates and acceptance criteria.`,
          priority: priorities[(idx + 1) % priorities.length],
          status,
          progressPercent,
          createdBy: creatorId,
          assignedTo: intern.id,
          startDate,
          deadline,
          startedAt: progressPercent > 0 ? addDays(startDate, 0.5) : null,
          completedAt: status === TaskStatus.COMPLETED ? addDays(startDate, 3) : null,
          tags: ['intern-sprint', intern.department?.toLowerCase() ?? 'team'],
          links: {
            create: [
              {
                label: 'Task Details & SOP',
                driveUrl: `https://drive.google.com/file/d/intern-sop-${idx + 1}/view`,
                type: TaskLinkType.DETAILS,
                addedBy: creatorId,
              },
              {
                label: 'Reference Template',
                driveUrl: `https://docs.google.com/spreadsheets/d/intern-template-${idx + 1}/edit`,
                type: TaskLinkType.DETAILS,
                addedBy: creatorId,
              },
              ...(status === TaskStatus.COMPLETED || status === TaskStatus.UNDER_REVIEW
                ? [
                    {
                      label: 'Completed Work Submission',
                      driveUrl: `https://drive.google.com/file/d/intern-work-${idx + 1}/view`,
                      type: TaskLinkType.SUBMISSION,
                      addedBy: intern.id,
                    },
                  ]
                : []),
            ],
          },
          checklists: {
            create: [
              { text: 'Open Drive SOP and confirm access', isDone: progressPercent >= 25 },
              { text: 'Draft deliverable & submit link', isDone: progressPercent >= 90 },
            ],
          },
        },
      });

      await prisma.notification.create({
        data: {
          userId: intern.id,
          taskId: task.id,
          type: 'TASK_ASSIGNED',
          title: `New task assigned: ${task.title}`,
          body: `Deadline: ${deadline.toISOString().slice(0, 10)}. Open Task Details on Google Drive.`,
          channel: NotificationChannel.IN_APP,
          status: NotificationStatus.DELIVERED,
          sentAt: new Date(),
        },
      });
    }
  }

  console.log('Seed complete: 1 Admin, 3 Employees, 5 Interns, 30 Tasks.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
