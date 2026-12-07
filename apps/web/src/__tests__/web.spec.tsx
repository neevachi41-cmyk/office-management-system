import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TaskLinkType, TaskPriority, TaskStatus } from '@oms/shared';
import { TaskCard } from '../components/ui/TaskCard';
import { LoginPage } from '../pages/auth/AuthPages';

describe('Web UI Key Components', () => {
  it('renders TaskCard with Open Task Details Google Drive button and OVERDUE badge', () => {
    render(
      <MemoryRouter>
        <TaskCard
          task={{
            id: 'task-1',
            companyId: 'comp-1',
            title: 'Audit API Security',
            description: 'Verify RBAC guards across endpoints',
            priority: TaskPriority.HIGH,
            status: TaskStatus.IN_PROGRESS,
            isOverdue: true,
            progressPercent: 60,
            createdBy: 'emp-1',
            assignedTo: 'intern-1',
            assignee: {
              id: 'intern-1',
              name: 'Kabir Joshi',
              email: 'kabir.intern@oms.company',
              role: 'INTERN' as any,
              parentId: 'emp-1',
              department: 'Engineering',
            },
            startDate: new Date().toISOString(),
            deadline: new Date(Date.now() - 86400000).toISOString(),
            startedAt: null,
            completedAt: null,
            tags: ['security'],
            parentTaskId: null,
            recurrenceRule: null,
            links: [
              {
                id: 'link-1',
                taskId: 'task-1',
                label: 'Task Details',
                driveUrl: 'https://docs.google.com/document/d/abc/edit',
                type: TaskLinkType.DETAILS,
                addedBy: 'emp-1',
                createdAt: new Date().toISOString(),
              },
            ],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('Audit API Security')).toBeInTheDocument();
    expect(screen.getByText('OVERDUE')).toBeInTheDocument();
    const driveBtn = screen.getByRole('link', { name: /open task details/i });
    expect(driveBtn).toHaveAttribute('href', 'https://docs.google.com/document/d/abc/edit');
  });

  it('renders LoginPage with Demo Quick-Fill buttons for all 3 roles', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Employee' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Intern' })).toBeInTheDocument();
  });
});
