import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  X,
  Save,
  LoaderCircle,
  BookOpen,
  Settings2,
  Users,
  Video,
  ClipboardList,
  Plus,
  Trash2,
  Image as ImageIcon,
  FileText,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

import {
  updateTrainingModule,
  type TrainingModule,
  type TrainingQuestion,
  type TrainingContentItem,
} from '../../api/training/training.api';

import './TrainingEditModal.css';

import { useMemo } from 'react';
import { ChevronDown, Search, UserPlus } from 'lucide-react';

import {
  listEmployeesForOrganization,
} from '../../api/employees/employees.api';

import {
  listAdminOrganizations,
  type AdminOrganizationOption,
} from '../../api/organisations/orgUsers.api';

import { useAuthStore } from '../../stores/auth.store';

type EditTab = 'details' | 'settings' | 'employees' | 'content' | 'questions';

interface TrainingEditModalProps {
  open: boolean;
  module: TrainingModule | null;
  onClose: () => void;
  onUpdated: (module: TrainingModule) => void;
}

interface TrainingEditForm {
  title: string;
  category: string;
  slug: string;
  description: string;
  banner: string;
  thumbnailUrl: string;
  skillLevel: string;
  completionTime: number;
  tags: string;
  maxAttempts: number;
  passingMarks: number;
  attemptUntil: string;
  employeeIds: string[];
  videos: TrainingContentItem[];
  materials: TrainingContentItem[];
  questions: TrainingQuestion[];
}

const emptyForm: TrainingEditForm = {
  title: '',
  category: '',
  slug: '',
  description: '',
  banner: '',
  thumbnailUrl: '',
  skillLevel: 'beginner',
  completionTime: 30,
  tags: '',
  maxAttempts: 3,
  passingMarks: 70,
  attemptUntil: '',
  employeeIds: [],
  videos: [],
  materials: [],
  questions: [],
};

const tabs: {
  id: EditTab;
  label: string;
  icon: typeof BookOpen;
}[] = [
  { id: 'details', label: 'Basic Details', icon: BookOpen },
  { id: 'settings', label: 'Settings', icon: Settings2 },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'content', label: 'Content', icon: Video },
  { id: 'questions', label: 'Questions', icon: ClipboardList },
];


type TrainingEmployee = Awaited<
  ReturnType<typeof listEmployeesForOrganization>
>[number];

function toDateTimeLocal(value?: string) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value.slice(0, 16);
  }

  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000)
    .toISOString()
    .slice(0, 16);
}

function createEmptyQuestion(): TrainingQuestion {
  return {
    type: 'multiple_choice',
    question: '',
    options: ['', '', '', ''],
    correctAnswer: 0,
    correctAnswerText: '',
  };
}

function createEmptyContent(
  type: TrainingContentItem['type'],
): TrainingContentItem {
  return {
    title: '',
    type,
    contentRef: '',
    questions: [],
  };
}

export default function TrainingEditModal({
  open,
  module,
  onClose,
  onUpdated,
}: TrainingEditModalProps) {
  const [activeTab, setActiveTab] = useState<EditTab>('details');
  const [form, setForm] = useState<TrainingEditForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const userRole = useAuthStore((state) => state.userRole);
const orgId = useAuthStore((state) => state.orgId);

const isPlatformAdmin = userRole === 'admin';

const [organizations, setOrganizations] = useState<
  AdminOrganizationOption[]
>([]);

const [selectedOrganizationId, setSelectedOrganizationId] =
  useState<string>('');

const [employees, setEmployees] = useState<TrainingEmployee[]>([]);
const [employeesLoading, setEmployeesLoading] = useState(false);
const [organizationsLoading, setOrganizationsLoading] = useState(false);

const [employeeSearch, setEmployeeSearch] = useState('');
const [employeeDropdownOpen, setEmployeeDropdownOpen] = useState(false);
const [employeeError, setEmployeeError] = useState('');


useEffect(() => {
  if (!open || !isPlatformAdmin) return;

  let cancelled = false;

  async function loadOrganizations() {
    setOrganizationsLoading(true);
    setEmployeeError('');

    try {
      const result = await listAdminOrganizations();

      if (cancelled) return;

      setOrganizations(result);

      // Use the currently selected organisation when available.
      setSelectedOrganizationId((current) => {
        if (current) return current;

        if (
          orgId &&
          result.some((organization) => organization.id === orgId)
        ) {
          return orgId;
        }

        return 'all';
      });
    } catch (error) {
      if (!cancelled) {
        setEmployeeError(
          error instanceof Error
            ? error.message
            : 'Unable to load organisations.',
        );
      }
    } finally {
      if (!cancelled) {
        setOrganizationsLoading(false);
      }
    }
  }

  void loadOrganizations();

  return () => {
    cancelled = true;
  };
}, [open, isPlatformAdmin, orgId]);

useEffect(() => {
  if (!open) return;

  let cancelled = false;

  async function loadEmployees() {
    setEmployeesLoading(true);
    setEmployeeError('');

    try {
      let result: TrainingEmployee[] = [];

      if (isPlatformAdmin) {
        if (organizations.length > 0) {
          const employeeGroups = await Promise.all(
            organizations.map((organization) =>
              listEmployeesForOrganization(organization.id),
            ),
          );

          result = employeeGroups.flat();
        }
      } else if (orgId) {
        result = await listEmployeesForOrganization(orgId);
      }

      if (cancelled) return;

      const uniqueEmployees = new Map<string, TrainingEmployee>();

      result.forEach((employee) => {
        uniqueEmployees.set(employee.id, employee);
      });

      setEmployees([...uniqueEmployees.values()]);
    } catch (error) {
      if (!cancelled) {
        setEmployeeError(
          error instanceof Error
            ? error.message
            : 'Unable to load employees.',
        );
      }
    } finally {
      if (!cancelled) {
        setEmployeesLoading(false);
      }
    }
  }

  if (isPlatformAdmin && (organizationsLoading || organizations.length === 0)) {
    return;
  }

  void loadEmployees();

  return () => {
    cancelled = true;
  };
}, [
  open,
  isPlatformAdmin,
  orgId,
  organizations,
  organizationsLoading,
]);

useEffect(() => {
  if (!open) return;

  let cancelled = false;

  async function loadEmployees() {
    setEmployeesLoading(true);
    setEmployeeError('');

    try {
      let result: TrainingEmployee[] = [];

      if (isPlatformAdmin) {
        if (selectedOrganizationId === 'all') {
          if (organizations.length === 0) {
            result = [];
          } else {
            const employeeGroups = await Promise.all(
              organizations.map((organization) =>
                listEmployeesForOrganization(organization.id),
              ),
            );

            result = employeeGroups.flat();
          }
        } else if (selectedOrganizationId) {
          result = await listEmployeesForOrganization(
            selectedOrganizationId,
          );
        }
      } else if (orgId) {
        result = await listEmployeesForOrganization(orgId);
      }

      if (cancelled) return;

      // Avoid duplicates if an employee appears in more than one response.
      const uniqueEmployees = new Map<string, TrainingEmployee>();

      result.forEach((employee) => {
        uniqueEmployees.set(employee.id, employee);
      });

      setEmployees([...uniqueEmployees.values()]);
    } catch (error) {
      if (!cancelled) {
        setEmployeeError(
          error instanceof Error
            ? error.message
            : 'Unable to load employees.',
        );
      }
    } finally {
      if (!cancelled) {
        setEmployeesLoading(false);
      }
    }
  }

  // For platform admins, wait until the organisation list is available.
  if (isPlatformAdmin && organizationsLoading) return;

  void loadEmployees();

  return () => {
    cancelled = true;
  };
}, [
  open,
  isPlatformAdmin,
  orgId,
  selectedOrganizationId,
  organizations,
  organizationsLoading,
]);

const selectedEmployees = useMemo(() => {
  const selectedIds = new Set(form.employeeIds);

  return employees.filter((employee) =>
    selectedIds.has(employee.id),
  );
}, [employees, form.employeeIds]);
const availableEmployees = useMemo(() => {
  const selectedIds = new Set(form.employeeIds);
  const search = employeeSearch.trim().toLowerCase();

  return employees.filter((employee) => {
    if (selectedIds.has(employee.id)) return false;

    const employeeData = employee as TrainingEmployee & {
      organisationId?: string;
      organizationId?: string;
      orgId?: string;
    };

    const employeeOrganizationId =
      employeeData.organisationId ??
      employeeData.organizationId ??
      employeeData.orgId;

    // Platform admin can filter employees by organisation.
    if (
      isPlatformAdmin &&
      selectedOrganizationId !== 'all' &&
      employeeOrganizationId !== selectedOrganizationId
    ) {
      return false;
    }

    const name = employee.name?.toLowerCase() ?? '';
    const email = employee.email?.toLowerCase() ?? '';

    return (
      !search ||
      name.includes(search) ||
      email.includes(search)
    );
  });
}, [
  employees,
  employeeSearch,
  form.employeeIds,
  isPlatformAdmin,
  selectedOrganizationId,
]);

function addEmployee(employee: TrainingEmployee) {
  if (form.employeeIds.includes(employee.id)) return;

  updateField('employeeIds', [
    ...form.employeeIds,
    employee.id,
  ]);

  setEmployeeSearch('');
  setEmployeeDropdownOpen(false);
}

function removeEmployee(employeeId: string) {
  updateField(
    'employeeIds',
    form.employeeIds.filter((id) => id !== employeeId),
  );
}

  useEffect(() => {
    if (!open || !module) return;

    setActiveTab('details');
    setError('');
    setSuccess('');

    setForm({
      title: module.title ?? '',
      category: module.category ?? '',
      slug: module.slug ?? '',
      description: module.description ?? '',
      banner: module.banner ?? '',
      thumbnailUrl: module.thumbnailUrl ?? '',
      skillLevel: module.skillLevel ?? 'beginner',
      completionTime: module.completionTime ?? 30,
      tags: (module.tags ?? []).join(', '),
      maxAttempts: module.maxAttempts ?? 3,
      passingMarks: module.passingMarks ?? 70,
      attemptUntil: toDateTimeLocal(module.attemptUntil),
      employeeIds: module.employeeIds ?? [],
      videos: (module.videos ?? []).map((item) => ({ ...item })),
      materials: (module.materials ?? []).map((item) => ({ ...item })),
      questions: (module.questions ?? []).map((question) => ({
        ...question,
        options: [...(question.options ?? [])],
      })),
    });
  }, [open, module]);

  if (!open || !module) return null;

  function updateField<K extends keyof TrainingEditForm>(
    key: K,
    value: TrainingEditForm[K],
  ) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  }

  function updateQuestion(
    index: number,
    key: keyof TrainingQuestion,
    value: string | number | string[],
  ) {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((question, questionIndex) =>
        questionIndex === index
          ? { ...question, [key]: value }
          : question,
      ),
    }));
  }

  function updateQuestionOption(
    questionIndex: number,
    optionIndex: number,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((question, index) => {
        if (index !== questionIndex) return question;

        const options = [...question.options];
        options[optionIndex] = value;

        return { ...question, options };
      }),
    }));
  }

  function updateContentItem(
    collection: 'videos' | 'materials',
    index: number,
    key: keyof TrainingContentItem,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      [collection]: current[collection].map((item, itemIndex) =>
        itemIndex === index
          ? { ...item, [key]: value }
          : item,
      ),
    }));
  }

  function removeContentItem(
    collection: 'videos' | 'materials',
    index: number,
  ) {
    setForm((current) => ({
      ...current,
      [collection]: current[collection].filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    }));
  }

  function validateForm() {
    if (!form.title.trim()) return 'Training title is required.';
    if (!form.category.trim()) return 'Training category is required.';
    if (!form.slug.trim()) return 'Training slug is required.';

    if (form.completionTime <= 0) {
      return 'Completion time must be greater than zero.';
    }

    if (form.maxAttempts < 1) {
      return 'Maximum attempts must be at least 1.';
    }

    if (form.passingMarks < 0 || form.passingMarks > 100) {
      return 'Passing marks must be between 0 and 100.';
    }

    for (let index = 0; index < form.questions.length; index += 1) {
      const question = form.questions[index];

      if (!question.question.trim()) {
        return `Question ${index + 1} needs question text.`;
      }

      if (
        question.type === 'multiple_choice' &&
        question.options.filter((option) => option.trim()).length < 2
      ) {
        return `Question ${index + 1} needs at least two options.`;
      }
    }

    for (const item of [...form.videos, ...form.materials]) {
      if (!item.title.trim()) {
        return 'Every video and material must have a title.';
      }

      if (!item.contentRef.trim()) {
        return `Add a content URL or reference for "${item.title}".`;
      }
    }

    return '';
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      setSuccess('');
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const employeeIds = form.employeeIds;

      const payload = {
        name: form.title.trim(),
        title: form.title.trim(),
        category: form.category.trim(),
        slug: form.slug.trim(),
        description: form.description.trim(),
        banner: form.banner.trim(),
        thumbnailUrl: form.thumbnailUrl.trim(),
        skillLevel: form.skillLevel,
        completionTime: Number(form.completionTime),
        tags: form.tags
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        maxAttempts: Number(form.maxAttempts),
        passingMarks: Number(form.passingMarks),
        attemptUntil: form.attemptUntil
          ? new Date(form.attemptUntil).toISOString()
          : null,
        employeeIds,
        questions: form.questions,
        videos: form.videos,
        materials: form.materials,
      };

      const updatedModule = await updateTrainingModule(
        module.id,
        payload,
      );

      setSuccess('Training module updated successfully.');
      onUpdated({
        ...module,
        ...updatedModule,
        ...payload,
        tags: payload.tags,
        employeeIds,
      } as TrainingModule);

      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update this training module.',
      );
    } finally {
      setSaving(false);
    }
  }

  function handleBackdropClick(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget && !saving) {
      onClose();
    }
  }

  return (
    <div
      className="training-edit-backdrop"
      onMouseDown={handleBackdropClick}
      role="presentation"
    >
      <section
        className="training-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="training-edit-title"
      >
        <header className="training-edit-header">
          <div className="training-edit-heading">
            <div className="training-edit-heading-icon">
              <BookOpen size={21} />
            </div>

            <div>
              <span className="training-edit-eyebrow">
                TRAINING MANAGEMENT
              </span>

              <h2 id="training-edit-title">
                Configure Training
              </h2>

              <p>
                Update training details, content and assessment settings.
              </p>
            </div>
          </div>

          <button
            type="button"
            className="training-edit-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </header>

        <nav className="training-edit-tabs" aria-label="Training sections">
          {tabs.map((tab) => {
            const Icon = tab.icon;

            return (
              <button
                type="button"
                key={tab.id}
                className={
                  activeTab === tab.id
                    ? 'training-edit-tab active'
                    : 'training-edit-tab'
                }
                onClick={() => {
                  setActiveTab(tab.id);
                  setError('');
                }}
              >
                <Icon size={17} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <form
          className="training-edit-form"
          onSubmit={handleSubmit}
        >
          <main className="training-edit-body">
            {activeTab === 'details' && (
              <div className="training-edit-section">
                <div className="training-edit-section-heading">
                  <div>
                    <h3>Basic Information</h3>
                    <p>
                      Manage the main information displayed for this training.
                    </p>
                  </div>
                </div>

                <div className="training-edit-grid">
                  <label className="training-edit-field">
                    <span>Training Title *</span>
                    <input
                      value={form.title}
                      onChange={(event) =>
                        updateField('title', event.target.value)
                      }
                      placeholder="Enter training title"
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>Category *</span>
                    <input
                      value={form.category}
                      onChange={(event) =>
                        updateField('category', event.target.value)
                      }
                      placeholder="e.g. Security Awareness"
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>Slug *</span>
                    <input
                      value={form.slug}
                      onChange={(event) =>
                        updateField('slug', event.target.value)
                      }
                      placeholder="security-awareness-training"
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>Skill Level</span>
                    <select
                      value={form.skillLevel}
                      onChange={(event) =>
                        updateField('skillLevel', event.target.value)
                      }
                    >
                      <option value="beginner">Beginner</option>
                      <option value="intermediate">Intermediate</option>
                      <option value="advanced">Advanced</option>
                    </select>
                  </label>
                </div>

                <label className="training-edit-field">
                  <span>Description</span>
                  <textarea
                    rows={5}
                    value={form.description}
                    onChange={(event) =>
                      updateField('description', event.target.value)
                    }
                    placeholder="Describe what employees will learn..."
                  />
                </label>

                <div className="training-edit-grid">
                  <label className="training-edit-field">
                    <span>
                      <ImageIcon size={15} />
                      Banner URL
                    </span>
                    <input
                      value={form.banner}
                      onChange={(event) =>
                        updateField('banner', event.target.value)
                      }
                      placeholder="https://..."
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>
                      <ImageIcon size={15} />
                      Thumbnail URL
                    </span>
                    <input
                      value={form.thumbnailUrl}
                      onChange={(event) =>
                        updateField('thumbnailUrl', event.target.value)
                      }
                      placeholder="https://..."
                    />
                  </label>
                </div>

                <label className="training-edit-field">
                  <span>Tags</span>
                  <input
                    value={form.tags}
                    onChange={(event) =>
                      updateField('tags', event.target.value)
                    }
                    placeholder="security, awareness, phishing"
                  />
                  <small>Separate multiple tags with commas.</small>
                </label>
              </div>
            )}

            {activeTab === 'settings' && (
              <div className="training-edit-section">
                <div className="training-edit-section-heading">
                  <div>
                    <h3>Training Settings</h3>
                    <p>
                      Configure duration, assessment and attempt limits.
                    </p>
                  </div>
                </div>

                <div className="training-edit-grid">
                  <label className="training-edit-field">
                    <span>Completion Time (minutes)</span>
                    <input
                      type="number"
                      min="1"
                      value={form.completionTime}
                      onChange={(event) =>
                        updateField(
                          'completionTime',
                          Number(event.target.value),
                        )
                      }
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>Maximum Attempts</span>
                    <input
                      type="number"
                      min="1"
                      value={form.maxAttempts}
                      onChange={(event) =>
                        updateField(
                          'maxAttempts',
                          Number(event.target.value),
                        )
                      }
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>Passing Marks (%)</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={form.passingMarks}
                      onChange={(event) =>
                        updateField(
                          'passingMarks',
                          Number(event.target.value),
                        )
                      }
                    />
                  </label>

                  <label className="training-edit-field">
                    <span>Attempt Deadline</span>
                    <input
                      type="datetime-local"
                      value={form.attemptUntil}
                      onChange={(event) =>
                        updateField('attemptUntil', event.target.value)
                      }
                    />
                  </label>
                </div>
              </div>
            )}

          {activeTab === 'employees' && (
  <div className="training-edit-section">

    <div className="training-edit-section-heading">
      <div>
        <h3>Employee Assignment</h3>
        <p>
          Select employees who need to complete this training.
        </p>
      </div>

      <div className="training-edit-employee-count">
        <Users size={15} />
        {form.employeeIds.length} Selected
      </div>
    </div>

    {/* ORGANISATION SELECTOR - PLATFORM ADMIN ONLY */}
    {isPlatformAdmin && (
      <div className="training-edit-organization-box">
        <label className="training-edit-field">
          <span>Select Organisation</span>

          <select
            value={selectedOrganizationId}
            onChange={(event) => {
              setSelectedOrganizationId(event.target.value);
              setEmployeeSearch('');
              setEmployeeDropdownOpen(false);
            }}
            disabled={organizationsLoading}
          >
            <option value="all">All Organisations</option>

            {organizations.map((organization) => {
              const organizationData = organization as AdminOrganizationOption & {
                name?: string;
                organizationName?: string;
                organisationName?: string;
              };

              return (
                <option
                  key={organization.id}
                  value={organization.id}
                >
                  {organizationData.name ??
                    organizationData.organizationName ??
                    organizationData.organisationName ??
                    organization.id}
                </option>
              );
            })}
          </select>
        </label>

        {organizationsLoading && (
          <span className="training-edit-loading-text">
            Loading organisations...
          </span>
        )}
      </div>
    )}

    {/* EMPLOYEE SEARCH AND DROPDOWN */}
    <div className="training-edit-employee-selector">

      <div className="training-edit-section-label">
        <div>
          <UserPlus size={17} />
          <strong>Add Employees</strong>
        </div>

        <span>
          Search and select employees
        </span>
      </div>

      <div className="training-edit-employee-dropdown">

        <div className="training-edit-employee-search">
          <Search size={18} />

          <input
            type="text"
            value={employeeSearch}
            onChange={(event) => {
              setEmployeeSearch(event.target.value);
              setEmployeeDropdownOpen(true);
            }}
            onFocus={() => setEmployeeDropdownOpen(true)}
            placeholder="Search by employee name or email..."
            aria-expanded={employeeDropdownOpen}
          />

          <ChevronDown
            size={17}
            className={
              employeeDropdownOpen ? 'rotated' : ''
            }
          />
        </div>

        {employeeDropdownOpen && (
          <div className="training-edit-employee-options">

            {employeesLoading && (
              <div className="training-edit-employee-state">
                <LoaderCircle
                  size={19}
                  className="training-edit-spinner"
                />
                Loading employees...
              </div>
            )}

            {!employeesLoading &&
              availableEmployees.length === 0 && (
                <div className="training-edit-employee-state">
                  <Users size={20} />

                  <span>
                    {employees.length === 0
                      ? 'No employees found for this organisation.'
                      : 'No matching employees available.'}
                  </span>
                </div>
              )}

            {!employeesLoading &&
              availableEmployees.map((employee) => (
                <button
                  type="button"
                  key={employee.id}
                  className="training-edit-employee-option"
                  onClick={() => addEmployee(employee)}
                >
                  <div className="training-edit-employee-avatar">
                    {(employee.name?.trim().charAt(0) || 'E').toUpperCase()}
                  </div>

                  <div className="training-edit-employee-info">
                    <strong>{employee.name || 'Unnamed Employee'}</strong>
                    <span>{employee.email || 'No email available'}</span>
                  </div>

                  <span className="training-edit-employee-add">
                    <Plus size={17} />
                  </span>
                </button>
              ))}

          </div>
        )}

      </div>

      {employeeError && (
        <div className="training-edit-alert error">
          <AlertCircle size={17} />
          {employeeError}
        </div>
      )}

      <small className="training-edit-helper">
        Click an employee to add them to this training.
      </small>

    </div>

    {/* SELECTED EMPLOYEES */}
    <div className="training-edit-selected-section">

      <div className="training-edit-selected-heading">
        <div>
          <Users size={17} />
          <strong>Selected Employees</strong>
        </div>

        <span>
          {form.employeeIds.length} employees
        </span>
      </div>

      {form.employeeIds.length === 0 ? (
        <div className="training-edit-empty">
          <Users size={25} />

          <strong>No employees selected</strong>

          <span>
            Search for employees above and click to add them.
          </span>
        </div>
      ) : (
        <div className="training-edit-selected-list">

          {form.employeeIds.map((employeeId) => {
            const employee = employees.find(
              (item) => item.id === employeeId,
            );

            return (
              <div
                className="training-edit-selected-employee"
                key={employeeId}
              >
                <div className="training-edit-employee-avatar">
                  {(employee?.name?.trim().charAt(0) || 'E').toUpperCase()}
                </div>

                <div className="training-edit-employee-info">
                  <strong>
                    {employee?.name || 'Employee details unavailable'}
                  </strong>

                  <span>
                    {employee?.email || 'Email unavailable'}
                  </span>
                </div>

                <button
                  type="button"
                  className="training-edit-employee-remove"
                  onClick={() => removeEmployee(employeeId)}
                  aria-label={`Remove ${employee?.name || 'employee'}`}
                  title="Remove employee"
                >
                  <X size={17} />
                </button>
              </div>
            );
          })}

        </div>
      )}

    </div>

  </div>
)}

            {activeTab === 'content' && (
              <div className="training-edit-section">
                <div className="training-edit-section-heading training-edit-heading-row">
                  <div>
                    <h3>Training Content</h3>
                    <p>
                      Add or edit videos and supporting materials.
                    </p>
                  </div>
                </div>

                <div className="training-edit-subsection">
                  <div className="training-edit-subheading">
                    <div>
                      <Video size={18} />
                      <h4>Videos</h4>
                    </div>

                    <button
                      type="button"
                      className="training-edit-add-button"
                      onClick={() =>
                        updateField('videos', [
                          ...form.videos,
                          createEmptyContent('video'),
                        ])
                      }
                    >
                      <Plus size={16} />
                      Add Video
                    </button>
                  </div>

                  {form.videos.length === 0 && (
                    <div className="training-edit-empty">
                      No videos added yet.
                    </div>
                  )}

                  {form.videos.map((item, index) => (
                    <div
                      className="training-edit-content-card"
                      key={`video-${index}`}
                    >
                      <div className="training-edit-content-card-header">
                        <strong>Video {index + 1}</strong>

                        <button
                          type="button"
                          className="training-edit-remove-button"
                          onClick={() =>
                            removeContentItem('videos', index)
                          }
                          aria-label={`Remove video ${index + 1}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      <label className="training-edit-field">
                        <span>Video Title</span>
                        <input
                          value={item.title}
                          onChange={(event) =>
                            updateContentItem(
                              'videos',
                              index,
                              'title',
                              event.target.value,
                            )
                          }
                          placeholder="Enter video title"
                        />
                      </label>

                      <label className="training-edit-field">
                        <span>Video URL / Content Reference</span>
                        <input
                          value={item.contentRef}
                          onChange={(event) =>
                            updateContentItem(
                              'videos',
                              index,
                              'contentRef',
                              event.target.value,
                            )
                          }
                          placeholder="https://..."
                        />
                      </label>
                    </div>
                  ))}
                </div>

                <div className="training-edit-subsection">
                  <div className="training-edit-subheading">
                    <div>
                      <FileText size={18} />
                      <h4>Materials</h4>
                    </div>

                    <button
                      type="button"
                      className="training-edit-add-button"
                      onClick={() =>
                        updateField('materials', [
                          ...form.materials,
                          createEmptyContent('pdf'),
                        ])
                      }
                    >
                      <Plus size={16} />
                      Add Material
                    </button>
                  </div>

                  {form.materials.length === 0 && (
                    <div className="training-edit-empty">
                      No materials added yet.
                    </div>
                  )}

                  {form.materials.map((item, index) => (
                    <div
                      className="training-edit-content-card"
                      key={`material-${index}`}
                    >
                      <div className="training-edit-content-card-header">
                        <strong>Material {index + 1}</strong>

                        <button
                          type="button"
                          className="training-edit-remove-button"
                          onClick={() =>
                            removeContentItem('materials', index)
                          }
                          aria-label={`Remove material ${index + 1}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      <label className="training-edit-field">
                        <span>Material Title</span>
                        <input
                          value={item.title}
                          onChange={(event) =>
                            updateContentItem(
                              'materials',
                              index,
                              'title',
                              event.target.value,
                            )
                          }
                          placeholder="Enter material title"
                        />
                      </label>

                      <div className="training-edit-grid">
                        <label className="training-edit-field">
                          <span>Material Type</span>
                          <select
                            value={item.type}
                            onChange={(event) =>
                              updateContentItem(
                                'materials',
                                index,
                                'type',
                                event.target.value,
                              )
                            }
                          >
                            <option value="pdf">PDF</option>
                            <option value="image">Image</option>
                            <option value="video">Video</option>
                          </select>
                        </label>

                        <label className="training-edit-field">
                          <span>Content URL / Reference</span>
                          <input
                            value={item.contentRef}
                            onChange={(event) =>
                              updateContentItem(
                                'materials',
                                index,
                                'contentRef',
                                event.target.value,
                              )
                            }
                            placeholder="https://..."
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'questions' && (
              <div className="training-edit-section">
                <div className="training-edit-section-heading training-edit-heading-row">
                  <div>
                    <h3>Questions & Assessment</h3>
                    <p>
                      Manage assessment questions and correct answers.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="training-edit-add-button"
                    onClick={() =>
                      updateField('questions', [
                        ...form.questions,
                        createEmptyQuestion(),
                      ])
                    }
                  >
                    <Plus size={16} />
                    Add Question
                  </button>
                </div>

                {form.questions.length === 0 && (
                  <div className="training-edit-empty">
                    <ClipboardList size={25} />
                    <strong>No questions added</strong>
                    <span>Add questions to assess employee understanding.</span>
                  </div>
                )}

                {form.questions.map((question, index) => (
                  <div
                    className="training-edit-question-card"
                    key={`question-${index}`}
                  >
                    <div className="training-edit-content-card-header">
                      <strong>Question {index + 1}</strong>

                      <button
                        type="button"
                        className="training-edit-remove-button"
                        onClick={() =>
                          updateField(
                            'questions',
                            form.questions.filter(
                              (_, questionIndex) => questionIndex !== index,
                            ),
                          )
                        }
                        aria-label={`Remove question ${index + 1}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <label className="training-edit-field">
                      <span>Question Type</span>
                      <select
                        value={question.type}
                        onChange={(event) => {
                          const type = event.target.value as TrainingQuestion['type'];

                          updateQuestion(
                            index,
                            'type',
                            type,
                          );

                          if (type === 'true_false') {
                            updateQuestion(
                              index,
                              'options',
                              ['True', 'False'],
                            );
                            updateQuestion(index, 'correctAnswer', 0);
                          } else {
                            updateQuestion(
                              index,
                              'options',
                              ['', '', '', ''],
                            );
                            updateQuestion(index, 'correctAnswer', 0);
                          }
                        }}
                      >
                        <option value="multiple_choice">
                          Multiple Choice
                        </option>
                        <option value="true_false">
                          True / False
                        </option>
                      </select>
                    </label>

                    <label className="training-edit-field">
                      <span>Question</span>
                      <textarea
                        rows={3}
                        value={question.question}
                        onChange={(event) =>
                          updateQuestion(
                            index,
                            'question',
                            event.target.value,
                          )
                        }
                        placeholder="Enter your question..."
                      />
                    </label>

                    <div className="training-edit-options">
                      <span className="training-edit-options-label">
                        Answer Options
                      </span>

                      {question.options.map((option, optionIndex) => (
                        <div
                          className="training-edit-option-row"
                          key={optionIndex}
                        >
                          <input
                            type="radio"
                            name={`correct-answer-${index}`}
                            checked={
                              Number(question.correctAnswer) === optionIndex
                            }
                            onChange={() =>
                              updateQuestion(
                                index,
                                'correctAnswer',
                                optionIndex,
                              )
                            }
                            aria-label={`Set option ${optionIndex + 1} as correct`}
                          />

                          <input
                            value={option}
                            disabled={question.type === 'true_false'}
                            onChange={(event) =>
                              updateQuestionOption(
                                index,
                                optionIndex,
                                event.target.value,
                              )
                            }
                            placeholder={`Option ${optionIndex + 1}`}
                          />
                        </div>
                      ))}

                      <small>
                        Select the radio button beside the correct answer.
                      </small>
                    </div>

                    <label className="training-edit-field">
                      <span>Correct Answer Text (optional)</span>
                      <input
                        value={question.correctAnswerText ?? ''}
                        onChange={(event) =>
                          updateQuestion(
                            index,
                            'correctAnswerText',
                            event.target.value,
                          )
                        }
                        placeholder="Explanation for the correct answer"
                      />
                    </label>
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="training-edit-alert error" role="alert">
                <AlertCircle size={18} />
                <span>{error}</span>
              </div>
            )}

            {success && (
              <div className="training-edit-alert success" role="status">
                <CheckCircle2 size={18} />
                <span>{success}</span>
              </div>
            )}
          </main>

          <footer className="training-edit-footer">
            <span className="training-edit-required">
              * Required fields
            </span>

            <div className="training-edit-footer-actions">
              <button
                type="button"
                className="training-edit-cancel"
                onClick={onClose}
                disabled={saving}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="training-edit-save"
                disabled={saving}
              >
                {saving ? (
                  <>
                    <LoaderCircle className="training-edit-spinner" size={17} />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save size={17} />
                    Save Changes
                  </>
                )}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
}