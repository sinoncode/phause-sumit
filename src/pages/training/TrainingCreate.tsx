import { useEffect, useMemo, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import {

  ArrowLeft,

  ArrowUpRight,

  BookOpen,

  CalendarDays,

  Check,

  CheckCircle2,

  ChevronDown,

  FileImage,

  FileText,

  FileVideo,

  ImagePlus,

  Loader2,

  Plus,

  Search,

  Trash2,

  UploadCloud,

  Users,

  X,

} from 'lucide-react';



import { PageHead } from '../../components/shell/PageHead';

import { apiClient, API_BASE_URL } from '../../api/client';
import { getAppToken, useAuthStore } from '../../stores/auth.store';
import { assignTraining } from '../../api/training/training.api';

import {

  listAdminOrganizations,

  type AdminOrganizationOption,

} from '../../api/organisations/orgUsers.api';

import './TrainingCreate.css';


import {
  listEmployeesForOrganization,
} from '../../api/employees/employees.api';



/* =========================================================

   API CONFIGURATION



   Confirm these two routes with your backend developer.

========================================================= */



const API = {
  employees: '/api/employees',
  upload: '/api/training/materials/upload',
  createTraining: '/api/training/modules',
};



type QuestionType = 'multiple_choice' | 'true_false';

type MaterialType = 'video' | 'pdf' | 'image';



interface Employee {

  id: string;

  organisationId?: string;

  name: string;

  email: string;

  department?: string;

  avatar?: string;

}



interface Question {

  id: string;

  type: QuestionType;

  prompt: string;

  options: string[];

  correctAnswer: number;

}



interface Material {
  id: string;
  title: string;
  type: MaterialType;
  file: File | null;
  url: string;
  questions: Question[];
}

interface TrainingMaterialPayload {
  title: string;
  type: MaterialType;
  contentRef: string;
  questions: ReturnType<typeof serializeQuestion>[];
}


interface TrainingForm {
  title: string;
  category: string;
  slug: string;
  description: string;
  bannerFile: File | null;
  thumbnailUrl: string;
  skillLevel: 'beginner' | 'intermediate' | 'advanced';
  completionTime: number;
  tags: string;
  maxAttempts: number;

  passingMarks: number;

  attemptUntil: string;

  employeeIds: string[];

  questions: Question[];

  materials: Material[];

}



interface ApiEmployee {

  id?: string | number;

  _id?: string;

  userId?: string;

  name?: string;

  fullName?: string;

  firstName?: string;

  lastName?: string;

  email?: string;

  department?: string;

  avatar?: string;

  profileImage?: string;

}



const MIN_OPTIONS = 6;

const MAX_FILE_SIZE_MB = 500;



const ACCEPTED_FILES: Record<MaterialType, string[]> = {

  video: ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'],

  pdf: ['application/pdf'],

  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],

};



const makeId = () =>

  typeof crypto !== 'undefined' && 'randomUUID' in crypto

    ? crypto.randomUUID()

    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;



const slugify = (value: string) =>

  value

    .toLowerCase()

    .trim()

    .replace(/[^a-z0-9]+/g, '-')

    .replace(/^-|-$/g, '');



const todayISO = () => {

  const date = new Date();

  const year = date.getFullYear();

  const month = String(date.getMonth() + 1).padStart(2, '0');

  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;

};



const createQuestion = (

  type: QuestionType = 'multiple_choice',

): Question => ({

  id: makeId(),

  type,

  prompt: '',

  options:

    type === 'true_false'

      ? ['True', 'False']

      : Array.from({ length: MIN_OPTIONS }, () => ''),

  correctAnswer: -1,

});



const createMaterial = (type: MaterialType = 'video'): Material => ({

  id: makeId(),

  title: '',

  type,

  file: null,

  url: '',

  questions: [],

});



const emptyForm = (): TrainingForm => ({

  title: '',
  category: '',
  slug: '',
  description: '',
  bannerFile: null,
  thumbnailUrl: '',
  skillLevel: 'beginner',
  completionTime: 30,
  tags: '',
  maxAttempts: 3,

  passingMarks: 70,

  attemptUntil: '',

  employeeIds: [],

  questions: [],

  materials: [],

});



/* =========================================================

   AUTHENTICATED REQUEST HELPERS

========================================================= */



function getTrainingToken(): string | null {
  const { adminToken, orgId, userRole } = useAuthStore.getState();
  if (userRole === 'admin' && !orgId) {
    throw new Error('Select an organization before accessing training.');
  }
  return userRole === 'admin' ? adminToken : getAppToken();
}

function getAuthHeaders(tenantId?: string | null): Record<string, string> {
  const { adminToken, userRole } = useAuthStore.getState();
  const token = userRole === 'admin' ? adminToken : getAppToken();



  if (!token) {

    throw new Error('Your session has expired. Please sign in again.');

  }

  const headers: Record<string, string> = {

    Authorization: `Bearer ${token}`,

  };



  const orgId = tenantId ?? useAuthStore.getState().orgId;



  if (orgId) {

    headers['x-tenant-id'] = orgId;

  }



  return headers;

}



async function fetchEmployees(tenantId?: string | null): Promise<Employee[]> {

  const response = await fetch(`${API_BASE_URL}${API.employees}`, {

    method: 'GET',

    headers: {

      ...getAuthHeaders(tenantId),

      Accept: 'application/json',

    },

  });



  const result = await response.json();



  if (!response.ok) {

    throw new Error(result.message || 'Unable to load employees.');

  }



  const rows: ApiEmployee[] = Array.isArray(result)

    ? result

    : result.data?.employees ??

      result.employees ??

      result.data?.users ??

      result.users ??

      result.data ??

      [];



  if (!Array.isArray(rows)) {

    throw new Error('Unexpected employee API response format.');

  }



  return rows.map((employee) => {

    const name =

      employee.name ||

      employee.fullName ||

      [employee.firstName, employee.lastName].filter(Boolean).join(' ') ||

      employee.email ||

      'Unnamed employee';



    return {

      id: String(

        employee.id ?? employee._id ?? employee.userId ?? '',

      ),

      name,

      email: employee.email || '',

      department: employee.department || '',

      avatar: employee.avatar || employee.profileImage || '',

    };

  }).filter((employee) => employee.id);

}



async function uploadMaterial(

  file: File,

  tenantId?: string | null,

): Promise<string> {

  const formData = new FormData();



  // Generic field. Change this if your backend expects another name.

  formData.append('file', file);



  const response = await fetch(`${API_BASE_URL}${API.upload}`, {

    method: 'POST',

    headers: getAuthHeaders(tenantId),

    body: formData,

  });



  const result = await response.json();



  if (!response.ok) {

    throw new Error(result.message || `Unable to upload ${file.name}.`);

  }



  const url =

    result.url ||

    result.fileUrl ||

    result.contentRef ||

    result.data?.url ||

    result.data?.fileUrl ||

    result.data?.contentRef;



  if (!url) {

    throw new Error(`No uploaded file URL returned for ${file.name}.`);

  }



  return url;

}



/* =========================================================

   VALIDATION

========================================================= */



function validateQuestion(question: Question): string | null {

  if (!question.prompt.trim()) {

    return 'Please enter the question.';

  }



  if (question.type === 'multiple_choice') {

    if (question.options.length < MIN_OPTIONS) {

      return 'Multiple-choice questions need at least six options.';

    }



    if (question.options.some((option) => !option.trim())) {

      return 'Please complete all answer options.';

    }

  }



  if (

    question.correctAnswer < 0 ||

    question.correctAnswer >= question.options.length

  ) {

    return 'Please select the correct answer.';

  }



  return null;

}


function isValidMaterialUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
function validateForm(form: TrainingForm, isGlobal = false): string | null {
  if (!form.title.trim()) return 'Training title is required.';
  if (!form.category.trim()) return 'Training category is required.';
  if (!form.slug.trim()) return 'Module slug is required.';
  if (!Number.isFinite(form.completionTime) || form.completionTime < 1) {
    return 'Completion time must be at least 1 minute.';
  }



  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug)) {

    return 'Use lowercase letters, numbers and hyphens in the slug.';

  }



  if (!Number.isInteger(form.maxAttempts) || form.maxAttempts < 1) {

    return 'Maximum attempts must be at least 1.';

  }



  if (!Number.isInteger(form.passingMarks) || form.passingMarks < 0 || form.passingMarks > 100) {

    return 'Passing marks must be a whole number between 0 and 100.';

  }



  if (!form.attemptUntil) {

    return 'Please select an attempt-until date.';

  }



  if (form.attemptUntil <= todayISO()) {

    return 'Attempt-until date must be a future date.';

  }



  if (!isGlobal && form.employeeIds.length === 0) {

    return 'Please assign this training to at least one employee.';

  }



  if (

    form.questions.length === 0 &&

    form.materials.length === 0

  ) {

    return 'Add at least one training material or question.';

  }



  for (const question of form.questions) {

    const error = validateQuestion(question);

    if (error) return error;

  }



  for (const material of form.materials) {

    if (!material.title.trim()) {

      return 'Please enter a title for every training material.';

    }



    if (!material.file && !material.url.trim()) {
  return `Please upload a file or provide a link for "${material.title}".`;
}

if (material.url.trim() && !material.file) {
  if (!isValidMaterialUrl(material.url.trim())) {
    return `Please enter a valid URL for "${material.title}".`;
  }
}



    for (const question of material.questions) {

      const error = validateQuestion(question);

      if (error) return error;

    }

  }



  return null;

}



/* =========================================================

   MAIN COMPONENT

========================================================= */



export function TrainingCreate() {

  const navigate = useNavigate();

  const userRole = useAuthStore((state) => state.userRole);

  const orgId = useAuthStore((state) => state.orgId);

  const setOrgId = useAuthStore((state) => state.setOrgId);

  const isPlatformAdmin = userRole === 'admin';



  const [form, setForm] = useState<TrainingForm>(emptyForm());

  const [employees, setEmployees] = useState<Employee[]>([]);

  const [organizations, setOrganizations] = useState<AdminOrganizationOption[]>([]);

  const [selectedOrganizationId, setSelectedOrganizationId] = useState(
    () => useAuthStore.getState().orgId ?? '',
  );
  const isGlobalTraining =
    isPlatformAdmin && selectedOrganizationId === 'all';

  const [organizationLoading, setOrganizationLoading] = useState(isPlatformAdmin);

  const [organizationError, setOrganizationError] = useState('');

  const [employeeSearch, setEmployeeSearch] = useState('');

  const [employeeDropdownOpen, setEmployeeDropdownOpen] = useState(false);

  const [employeeLoading, setEmployeeLoading] = useState(true);

  const [employeeError, setEmployeeError] = useState('');

  const [bannerPreview, setBannerPreview] = useState('');

  const [slugEdited, setSlugEdited] = useState(false);

  const [busy, setBusy] = useState(false);

  const [uploadStatus, setUploadStatus] = useState('');

  const [error, setError] = useState('');

  const [success, setSuccess] = useState('');

  useEffect(
    () => () => {
      if (bannerPreview) URL.revokeObjectURL(bannerPreview);
    },
    [bannerPreview],
  );

  useEffect(() => {

    if (!isPlatformAdmin) {

      setOrganizationLoading(false);

      return;

    }



    let active = true;



    listAdminOrganizations()

      .then((data) => {

        if (!active) return;

        setOrganizations(data);

        const storedOrganizationId = useAuthStore.getState().orgId;

        const selectedId = data.some(

          (organization) => organization.id === storedOrganizationId,

        )

          ? storedOrganizationId!

          : '';

        setSelectedOrganizationId(selectedId);

        setOrgId(selectedId);

      })

      .catch((err) => {

        if (active) {

          setOrganizationError(

            err instanceof Error

              ? err.message

              : 'Unable to load organizations.',

          );

        }

      })

      .finally(() => {

        if (active) setOrganizationLoading(false);

      });



    return () => {

      active = false;

    };

  }, [isPlatformAdmin, setOrgId]);



useEffect(() => {
  let active = true;

  const loadEmployees = async () => {
    try {
      setEmployeeLoading(true);
      setEmployeeError('');
      let loadedEmployees: Employee[];

      if (isPlatformAdmin) {
        if (selectedOrganizationId === 'all') {
          loadedEmployees = [];
        } else if (selectedOrganizationId) {
          loadedEmployees = await listEmployeesForOrganization(
            selectedOrganizationId,
          );
        } else {
          loadedEmployees = [];
        }
      } else {
        // Tenant users continue using the existing tenant-specific method
        loadedEmployees = await fetchEmployees(orgId);
      }

      if (!active) return;
      setEmployees(loadedEmployees);
    } catch (error) {
      if (active) {
        setEmployeeError(
          error instanceof Error
            ? error.message
            : 'Unable to load employees.',
        );
      }
    } finally {
      if (active) {
        setEmployeeLoading(false);
      }
    }
  };

  loadEmployees();

  return () => {
    active = false;
  };
}, [isPlatformAdmin, orgId, selectedOrganizationId]);



  const selectedEmployees = useMemo(

    () =>

      form.employeeIds

        .map((id) => employees.find((employee) => employee.id === id))

        .filter((employee): employee is Employee => Boolean(employee)),

    [form.employeeIds, employees],

  );


const organizationEmployees = useMemo(() => {
  if (!isPlatformAdmin || selectedOrganizationId === 'all') {
    return employees;
  }

  return employees.filter(
    (employee) =>
      employee.organisationId === selectedOrganizationId,
  );
}, [employees, selectedOrganizationId, isPlatformAdmin]);


  const filteredEmployees = useMemo(() => {

    const query = employeeSearch.toLowerCase().trim();



    return organizationEmployees.filter((employee) => {

      const matches =

        !query ||

        employee.name.toLowerCase().includes(query) ||

        employee.email.toLowerCase().includes(query) ||

        employee.department?.toLowerCase().includes(query);



      return matches && !form.employeeIds.includes(employee.id);

    });

  }, [organizationEmployees, employeeSearch, form.employeeIds]);



  const questionCount =

    form.questions.length +

    form.materials.reduce(

      (total, material) => total + material.questions.length,

      0,

    );



  function updateForm<K extends keyof TrainingForm>(

    key: K,

    value: TrainingForm[K],

  ) {

    setForm((current) => ({ ...current, [key]: value }));

  }



  function addEmployee(employee: Employee) {

    updateForm('employeeIds', [...form.employeeIds, employee.id]);

    setEmployeeSearch('');

  }

  function addAllAvailableEmployees() {
    if (filteredEmployees.length === 0) return;

    const employeeIds = new Set(form.employeeIds);
    filteredEmployees.forEach((employee) => employeeIds.add(employee.id));
    updateForm('employeeIds', [...employeeIds]);
    setEmployeeSearch('');
    setEmployeeDropdownOpen(false);
  }



  function removeEmployee(id: string) {

    updateForm(

      'employeeIds',

      form.employeeIds.filter((employeeId) => employeeId !== id),

    );

  }



  function addMaterial(type: MaterialType) {

    updateForm('materials', [...form.materials, createMaterial(type)]);

  }



  function updateMaterial(

    id: string,

    updater: (material: Material) => Material,

  ) {

    setForm((current) => ({

      ...current,

      materials: current.materials.map((material) =>

        material.id === id ? updater(material) : material,

      ),

    }));

  }



  function removeMaterial(id: string) {

    updateForm(

      'materials',

      form.materials.filter((material) => material.id !== id),

    );

  }



  function addQuestion(

    materialId?: string,

    type: QuestionType = 'multiple_choice',

  ) {

    if (!materialId) {

      updateForm('questions', [

        ...form.questions,

        createQuestion(type),

      ]);

      return;

    }



    updateMaterial(materialId, (material) => ({

      ...material,

      questions: [...material.questions, createQuestion(type)],

    }));

  }



  function updateQuestion(

    questionId: string,

    updater: (question: Question) => Question,

    materialId?: string,

  ) {

    if (!materialId) {

      updateForm(

        'questions',

        form.questions.map((question) =>

          question.id === questionId ? updater(question) : question,

        ),

      );

      return;

    }



    updateMaterial(materialId, (material) => ({

      ...material,

      questions: material.questions.map((question) =>

        question.id === questionId ? updater(question) : question,

      ),

    }));

  }



  function removeQuestion(questionId: string, materialId?: string) {

    if (!materialId) {

      updateForm(

        'questions',

        form.questions.filter((question) => question.id !== questionId),

      );

      return;

    }



    updateMaterial(materialId, (material) => ({

      ...material,

      questions: material.questions.filter(

        (question) => question.id !== questionId,

      ),

    }));

  }



function handleBannerUpload(file?: File) {
   if (!file) return;

   if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
     setError('Please upload a PNG, JPG or WEBP banner.');
     return;
   }

   if (file.size > 10 * 1024 * 1024) {
     setError('Banner image must not exceed 10 MB.');
     return;
   }

   setError('');
   setBannerPreview(URL.createObjectURL(file));
   updateForm('bannerFile', file);
 }


  function handleFile(materialId: string, file?: File) {

    if (!file) return;



    const material = form.materials.find((item) => item.id === materialId);

    if (!material) return;



    const allowed = ACCEPTED_FILES[material.type];



    if (!allowed.includes(file.type)) {

      setError(`This file type is not supported for ${material.type}.`);

      return;

    }





    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {

      setError(`File size must not exceed ${MAX_FILE_SIZE_MB} MB.`);

      return;

    }



    setError('');



    updateMaterial(materialId, (current) => ({

      ...current,

      file,

      url: '',

    }));

  }



  async function publishTraining(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    const tenantId = isPlatformAdmin
      ? isGlobalTraining
        ? organizations[0]?.id ?? ''
        : selectedOrganizationId
      : useAuthStore.getState().orgId;

    if (!tenantId) {
      setError('Select an organization before creating training.');
      return;
    }

    const validation = validateForm(form, isGlobalTraining);
    if (validation) {
      setError(validation);
      return;
    }

    setBusy(true);
    if (isPlatformAdmin) setOrgId(tenantId);

    try {
      let bannerUrl = '';
      if (form.bannerFile) {
        setUploadStatus('Uploading training banner...');
        bannerUrl = await uploadMaterial(form.bannerFile, tenantId);
      }

      const materialPayload: TrainingMaterialPayload[] = [];
      for (let index = 0; index < form.materials.length; index += 1) {
        const material = form.materials[index];
        let contentRef = material.url.trim();

        if (material.file) {
          setUploadStatus(
            'Uploading ' + material.title + ' (' + (index + 1) + '/' + form.materials.length + ')',
          );
          contentRef = await uploadMaterial(material.file, tenantId);
        }

        materialPayload.push({
          title: material.title.trim(),
          type: material.type,
          contentRef,
          questions: material.questions.map(serializeQuestion),
        });
      }

      setUploadStatus('Publishing training...');
      const created = await apiClient.post<Record<string, unknown>>(
        API.createTraining,
        getTrainingToken,
        {
          name: form.title.trim(),
          title: form.title.trim(),
          category: form.category.trim(),
          slug: form.slug.trim(),
          description: form.description.trim(),
          banner: bannerUrl,
          thumbnailUrl: form.thumbnailUrl.trim(),
          skillLevel: form.skillLevel,
          completionTime: form.completionTime,
          tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
          maxAttempts: form.maxAttempts,
          passingMarks: form.passingMarks,
          attemptUntil: form.attemptUntil,
          employeeIds: isGlobalTraining ? [] : form.employeeIds,
          isGlobal: isGlobalTraining,
          questions: form.questions.map(serializeQuestion),
          materials: materialPayload,
          videos: materialPayload.filter((item) => item.type === 'video'),
        },
      );

      const moduleId = String(created.id ?? '');
      if (!moduleId) {
        throw new Error('Training was created, but no module ID was returned.');
      }
      if (!isGlobalTraining) {
        await assignTraining(moduleId, form.employeeIds);
      }

      if (isPlatformAdmin) {
        navigate(`/training/preview/${encodeURIComponent(moduleId)}`);
        return;
      }

      setSuccess('Training published successfully.');
      window.setTimeout(() => navigate('/training'), 900);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to publish training.',
      );
    } finally {
      setBusy(false);
      setUploadStatus('');
    }
  }

  return (

    <main className="training-builder">

      <PageHead
        title="Create Training"
   subtitle="Build and publish training modules. Organizations assign global training to their own employees."
        actions={
          <button
            type="button"
            className="ax-btn ax-btn--secondary"
            onClick={() => navigate('/training')}
          >
            <ArrowLeft size={16} />
            Back
          </button>
        }
      />

      <form onSubmit={publishTraining} className="training-builder__form">

        {/* SUMMARY */}

        <div className="training-builder__overview">

          <div className="training-builder__overview-item">

            <span className="training-builder__overview-icon">

              <BookOpen size={19} />

            </span>

            <div>

              <strong>{form.materials.length}</strong>

              <span>Materials</span>

            </div>

          </div>



          <div className="training-builder__overview-item">

            <span className="training-builder__overview-icon">

              <CheckCircle2 size={19} />

            </span>

            <div>

              <strong>{questionCount}</strong>

              <span>Questions</span>

            </div>

          </div>



          <div className="training-builder__overview-item">

            <span className="training-builder__overview-icon">

              <Users size={19} />

            </span>

            <div>

              <strong>
                {isGlobalTraining ? '—' : form.employeeIds.length}
              </strong>
              <span>
                {isGlobalTraining
                  ? 'Assigned by each organization'
                  : 'Assigned employees'}
              </span>

            </div>

          </div>

        </div>



        {isPlatformAdmin && (

          <>

            <SectionHeading

              number="00"

              title="Select organization"

 description="Choose an organization for organization-only training, or All Organizations to create a global module. Each organization can assign global training to its own employees."

            />

            <section className="training-builder__card">

              <Field label="Organization" required>

                <select
  className="training-builder__input"
  value={selectedOrganizationId}
  onChange={(event) => {
    setSelectedOrganizationId(event.target.value);
    setEmployees([]);
    updateForm('employeeIds', []);
  }}
  disabled={organizationLoading}
>
  <option value="all">All Organizations</option>

  {organizations.map((organization) => (
    <option key={organization.id} value={organization.id}>
      {organization.name}
    </option>
  ))}
</select>

                {organizationError && (

                  <small role="alert">{organizationError}</small>

                )}

              </Field>

            </section>

          </>

        )}

      {!isGlobalTraining && (
        <>
   {/* EMPLOYEE ASSIGNMENT */}

        <SectionHeading

          number="01"

          title="Assign employees"

          description="Choose which employees should receive this training."

        />



        <section className="training-builder__card">

          <div className="training-builder__employee-top">

            <div>

              <h3>Select employees</h3>

              <p>Search and select multiple employees.</p>

            </div>


          <div className="training-builder__employee-actions">
            <button
              type="button"
              className="training-builder__select-all"
              onClick={addAllAvailableEmployees}
              disabled={
                busy ||
                employeeLoading ||
                filteredEmployees.length === 0
              }
            >
              <CheckCircle2 size={15} />
              Select all matching ({filteredEmployees.length})
            </button>
            <span className="training-builder__selected-count">
              {form.employeeIds.length} selected
            </span>
          </div>

          </div>



          <div className="training-builder__employee-picker">

            <div className="training-builder__employee-search">

              <Search size={18} />



              <input

                value={employeeSearch}

                placeholder="Search by employee name, email or department..."

                onFocus={() => setEmployeeDropdownOpen(true)}

                onChange={(event) => {

                  setEmployeeSearch(event.target.value);

                  setEmployeeDropdownOpen(true);

                }}

              />



              <button

                type="button"

                onClick={() =>

                  setEmployeeDropdownOpen((current) => !current)

                }

              >

                <ChevronDown size={17} />

              </button>

            </div>



            {employeeDropdownOpen && (

              <div className="training-builder__employee-dropdown">

                {employeeLoading ? (

                  <div className="training-builder__empty">

                    <Loader2 className="training-builder__spin" size={20} />

                    Loading employees...

                  </div>

                ) : employeeError ? (

                  <div className="training-builder__empty training-builder__empty--error">

                    {employeeError}

                  </div>

                ) : filteredEmployees.length === 0 ? (

                  <div className="training-builder__empty">

                    No matching employees found.

                  </div>

                ) : (

                  filteredEmployees.map((employee) => (

                    <button

                      type="button"

                      className="training-builder__employee-option"

                      key={employee.id}

                      onClick={() => addEmployee(employee)}

                    >

                      <Avatar employee={employee} />



                      <span>

                        <strong>{employee.name}</strong>

                        <small>

                          {employee.email}

                          {employee.department

                            ? ` · ${employee.department}`

                            : ''}

                        </small>

                      </span>



                      <Plus size={17} />

                    </button>

                  ))

                )}

              </div>

            )}

          </div>



          <div className="training-builder__selected-employees">

            <div className="training-builder__selected-heading">

              <strong>Assigned employees</strong>

              <span>{selectedEmployees.length}</span>

            </div>



            {selectedEmployees.length === 0 ? (

              <div className="training-builder__employee-empty">

                <Users size={23} />

                <strong>No employees selected</strong>

                <span>Selected employees will appear here.</span>

              </div>

            ) : (

              <div className="training-builder__employee-list">

                {selectedEmployees.map((employee) => (

                  <div

                    className="training-builder__employee-chip"

                    key={employee.id}

                  >

                    <Avatar employee={employee} />



                    <span>

                      <strong>{employee.name}</strong>

                      <small>{employee.email}</small>

                    </span>



                    <button

                      type="button"

                      aria-label={`Remove ${employee.name}`}

                      onClick={() => removeEmployee(employee.id)}

                    >

                      <X size={16} />

                    </button>

                  </div>

                ))}

              </div>

            )}

          </div>

        </section>
         </>
      )}


        {/* BASIC INFORMATION */}

        <SectionHeading

          number="01"

          title="Training information"

          description="Give your training module a name and organise it."

        />



        <section className="training-builder__card">

          <div className="training-builder__grid">

            <Field label="Training title" required full>

              <input

                className="training-builder__input"

                value={form.title}

                placeholder="e.g. Cybersecurity awareness training"

                onChange={(event) => {

                  const title = event.target.value;



                  setForm((current) => ({

                    ...current,

                    title,

                    slug: slugEdited ? current.slug : slugify(title),

                  }));

                }}

              />

            </Field>



            <Field label="Category" required>

              <input

                className="training-builder__input"

                value={form.category}

                placeholder="e.g. Security awareness"

                onChange={(event) =>

                  updateForm('category', event.target.value)

                }

              />

            </Field>



            <Field label="Module slug" required>

              <input

                className="training-builder__input"

                value={form.slug}

                placeholder="cybersecurity-awareness"

                onChange={(event) => {

                  setSlugEdited(true);

                  updateForm('slug', slugify(event.target.value));

                }}

              />

              <small>Used in the training module URL.</small>

            </Field>


            <Field label="Description" full>
              <textarea
                className="training-builder__input training-builder__textarea"
                value={form.description}
                placeholder="Describe what employees will learn."
                onChange={(event) => updateForm('description', event.target.value)}
              />
            </Field>

            <Field
              label="Upload banner"
              hint="PNG, JPG or WEBP. Maximum 10 MB."
              full
            >
              <label className="training-builder__banner-dropzone">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(event) => handleBannerUpload(event.target.files?.[0])}
                />
                {bannerPreview ? (
                  <img src={bannerPreview} alt="Training banner preview" className="training-builder__banner-preview" />
                ) : (
                  <>
                    <ImagePlus size={28} aria-hidden="true" />
                    <strong>Select a training banner</strong>
                    <span>PNG, JPG or WEBP</span>
                    <em>Browse</em>
                  </>
                )}
              </label>
              {bannerPreview && (
                <button
                  type="button"
                  className="training-builder__remove-banner"
                  onClick={() => {
                    setBannerPreview('');
                    updateForm('bannerFile', null);
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  Remove banner
                </button>
              )}
            </Field>

            <Field label="Thumbnail URL">
              <input
                className="training-builder__input"
                type="url"
                value={form.thumbnailUrl}
                placeholder="https://example.com/training-thumbnail.jpg"
                onChange={(event) => updateForm('thumbnailUrl', event.target.value)}
              />
            </Field>

            <Field label="Skill level" required>
              <select
                className="training-builder__input"
                value={form.skillLevel}
                onChange={(event) => updateForm('skillLevel', event.target.value as TrainingForm['skillLevel'])}
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </Field>

            <Field label="Completion time (minutes)" required>
              <input
                className="training-builder__input"
                type="number"
                min={1}
                value={form.completionTime}
                onChange={(event) => updateForm('completionTime', Math.max(1, Number(event.target.value)))}
              />
            </Field>

            <Field label="Tags" hint="Separate tags with commas." full>
              <input
                className="training-builder__input"
                value={form.tags}
                placeholder="Security, Phishing"
                onChange={(event) => updateForm('tags', event.target.value)}
              />
            </Field>
          </div>

        </section>



        {/* ATTEMPT SETTINGS */}

        <SectionHeading

          number="02"

          title="Attempt settings"

          description="Set the passing score, attempt limit, and completion deadline."

        />



        <section className="training-builder__card">

          <div className="training-builder__grid training-builder__grid--three">

            <Field

              label="Maximum attempts"

              required

              hint="Number of times an employee can attempt the training."

            >

              <div className="training-builder__number-control">

                <button

                  type="button"

                  onClick={() =>

                    updateForm(

                      'maxAttempts',

                      Math.max(1, form.maxAttempts - 1),

                    )

                  }

                  disabled={form.maxAttempts <= 1}

                >

                  −

                </button>



                <input

                  type="number"

                  min={1}

                  max={100}

                  value={form.maxAttempts}

                  onChange={(event) =>

                    updateForm(

                      'maxAttempts',

                      Math.max(1, Number(event.target.value)),

                    )

                  }

                />



                <button

                  type="button"

                  onClick={() =>

                    updateForm('maxAttempts', form.maxAttempts + 1)

                  }

                >

                  +

                </button>

              </div>

            </Field>



            <Field

              label="Passing marks"

              required

              hint="Minimum quiz score required to pass (0–100%)."

            >

              <div className="training-builder__number-control">

                <button

                  type="button"

                  onClick={() =>

                    updateForm('passingMarks', Math.max(0, form.passingMarks - 1))

                  }

                  disabled={form.passingMarks <= 0}

                  aria-label="Decrease passing marks"

                >

                  −

                </button>



                <input

                  type="number"

                  min={0}

                  max={100}

                  step={1}

                  value={form.passingMarks}

                  aria-label="Passing marks percentage"

                  onChange={(event) => {

                    const value = event.target.valueAsNumber;

                    updateForm(

                      'passingMarks',

                      Number.isNaN(value) ? 0 : Math.min(100, Math.max(0, value)),

                    );

                  }}

                />



                <button

                  type="button"

                  onClick={() =>

                    updateForm('passingMarks', Math.min(100, form.passingMarks + 1))

                  }

                  disabled={form.passingMarks >= 100}

                  aria-label="Increase passing marks"

                >

                  +

                </button>

              </div>

            </Field>



            <Field

              label="Attempt until"

              required

              hint="Employees must complete the training before this date."

            >

              <div className="training-builder__date-input">

                <CalendarDays size={18} />

                <input

                  type="date"

                  min={todayISO()}

                  value={form.attemptUntil}

                  onChange={(event) =>

                    updateForm('attemptUntil', event.target.value)

                  }

                />

              </div>

            </Field>

          </div>

        </section>



      



        {/* MATERIALS */}

        <SectionHeading

          number="04"

          title="Training materials"

          description="Add videos, PDF documents and images in any combination."

        />



        <div className="training-builder__material-actions">

          <button

            type="button"

            onClick={() => addMaterial('video')}

            disabled={busy}

          >

            <FileVideo size={19} />

            <span>

              <strong>Add video</strong>

              <small>MP4, WebM, MOV</small>

            </span>

            <Plus size={17} />

          </button>



          <button

            type="button"

            onClick={() => addMaterial('pdf')}

            disabled={busy}

          >

            <FileText size={19} />

            <span>

              <strong>Add PDF</strong>

              <small>PDF documents</small>

            </span>

            <Plus size={17} />

          </button>



          <button

            type="button"

            onClick={() => addMaterial('image')}

            disabled={busy}

          >

            <ImagePlus size={19} />

            <span>

              <strong>Add image</strong>

              <small>PNG, JPG, WebP</small>

            </span>

            <Plus size={17} />

          </button>

        </div>



        {form.materials.length === 0 && (

          <div className="training-builder__empty-material">

            <UploadCloud size={30} />

            <strong>No training materials yet</strong>

            <span>

              Add a video, PDF or image. You can also create a question-only

              training.

            </span>

          </div>

        )}



        {form.materials.map((material, index) => (

          <MaterialEditor

            key={material.id}

            material={material}

            index={index}

            disabled={busy}

            onChange={(updater) =>

              updateMaterial(material.id, updater)

            }

            onFile={(file) => handleFile(material.id, file)}

            onRemove={() => removeMaterial(material.id)}

            onAddQuestion={(type) =>

              addQuestion(material.id, type)

            }

            onUpdateQuestion={(questionId, updater) =>

              updateQuestion(questionId, updater, material.id)

            }

            onRemoveQuestion={(questionId) =>

              removeQuestion(questionId, material.id)

            }

          />

        ))}



        {/* STANDALONE QUESTIONS */}

        <SectionHeading

          number="05"

          title="Training questions"

          description="Add questions that employees must answer during the training."

        />



        <div className="training-builder__question-actions">

          <button

            type="button"

            onClick={() => addQuestion(undefined, 'multiple_choice')}

            disabled={busy}

          >

            <Plus size={17} />

            Add multiple choice

          </button>



          <button

            type="button"

            onClick={() => addQuestion(undefined, 'true_false')}

            disabled={busy}

          >

            <Plus size={17} />

            Add True / False

          </button>

        </div>



        {form.questions.map((question, index) => (

          <QuestionEditor

            key={question.id}

            question={question}

            index={index}

            disabled={busy}

            onChange={(updater) =>

              updateQuestion(question.id, updater)

            }

            onRemove={() => removeQuestion(question.id)}

          />

        ))}



        {/* ALERTS */}

        {error && (

          <div className="training-builder__alert training-builder__alert--error">

            <X size={18} />

            {error}

          </div>

        )}



        {success && (

          <div className="training-builder__alert training-builder__alert--success">

            <CheckCircle2 size={18} />

            {success}

          </div>

        )}



        {/* FOOTER */}

        <footer className="training-builder__footer">

          <div>

            <strong>Ready to publish?</strong>

            <span>

              {form.materials.length} materials · {questionCount} questions ·{' '}

              {form.employeeIds.length} employees

            </span>

          </div>



          <div className="training-builder__footer-actions">

            <button

              type="button"

              className="training-builder__cancel"

              onClick={() => navigate('/training')}

              disabled={busy}

            >

              Cancel

            </button>



            <button

              type="submit"

              className="training-builder__publish"

              disabled={busy}

            >

              {busy ? (

                <>

                  <Loader2 className="training-builder__spin" size={17} />

                  {uploadStatus || 'Publishing...'}

                </>

              ) : (

                <>

                  Publish training

                  <ArrowUpRight size={17} />

                </>

              )}

            </button>

          </div>

        </footer>

      </form>

    </main>

  );

}



/* =========================================================

   REUSABLE COMPONENTS

========================================================= */



function SectionHeading({

  number,

  title,

  description,

}: {

  number: string;

  title: string;

  description: string;

}) {

  return (

    <div className="training-builder__section-heading">

      <span>{number}</span>

      <div>

        <h2>{title}</h2>

        <p>{description}</p>

      </div>

    </div>

  );

}



function Field({

  label,

  required,

  hint,

  full,

  children,

}: {

  label: string;

  required?: boolean;

  hint?: string;

  full?: boolean;

  children: React.ReactNode;

}) {

  return (

    <label

      className={`training-builder__field${full ? ' training-builder__field--full' : ''}`}

    >

      <span>

        {label} {required && <b>*</b>}

      </span>

      {children}

      {hint && <small>{hint}</small>}

    </label>

  );

}



function Avatar({ employee }: { employee: Employee }) {

  if (employee.avatar) {

    return (

      <img

        className="training-builder__avatar"

        src={employee.avatar}

        alt=""

      />

    );

  }



  const initials = employee.name

    .split(' ')

    .filter(Boolean)

    .slice(0, 2)

    .map((part) => part[0])

    .join('')

    .toUpperCase();



  return (

    <span className="training-builder__avatar training-builder__avatar--initials">

      {initials || 'E'}

    </span>

  );

}



function serializeQuestion(question: Question) {

  return {

    type: question.type,
    question: question.prompt.trim(),
    options: question.options.map((option) => option.trim()),
    correctAnswer: question.correctAnswer,
    correctAnswerText: question.options[question.correctAnswer]?.trim() ?? '',
  };

}



/* =========================================================

   MATERIAL EDITOR

========================================================= */



function MaterialEditor({

  material,

  index,

  disabled,

  onChange,

  onFile,

  onRemove,

  onAddQuestion,

  onUpdateQuestion,

  onRemoveQuestion,

}: {

  material: Material;

  index: number;

  disabled: boolean;

  onChange: (updater: (material: Material) => Material) => void;

  onFile: (file?: File) => void;

  onRemove: () => void;

  onAddQuestion: (type: QuestionType) => void;

  onUpdateQuestion: (

    id: string,

    updater: (question: Question) => Question,

  ) => void;

  onRemoveQuestion: (id: string) => void;

}) {

  const [preview, setPreview] = useState('');



  useEffect(() => {

    if (!material.file) {

      setPreview('');

      return;

    }



    const url = URL.createObjectURL(material.file);

    setPreview(url);



    return () => URL.revokeObjectURL(url);

  }, [material.file]);



  const Icon =

    material.type === 'video'

      ? FileVideo

      : material.type === 'pdf'

        ? FileText

        : FileImage;



  return (

    <section className="training-builder__material">

      <header className="training-builder__material-header">

        <div>

          <span className={`training-builder__material-icon training-builder__material-icon--${material.type}`}>

            <Icon size={20} />

          </span>



          <div>

            <span>CONTENT {String(index + 1).padStart(2, '0')}</span>

            <h3>

              {material.type === 'video'

                ? 'Video material'

                : material.type === 'pdf'

                  ? 'PDF document'

                  : 'Image material'}

            </h3>

          </div>

        </div>



        <button

          type="button"

          className="training-builder__remove"

          onClick={onRemove}

          disabled={disabled}

        >

          <Trash2 size={16} />

          Remove

        </button>

      </header>



      <div className="training-builder__material-body">

        <Field label="Material title" required>

          <input

            className="training-builder__input"

            value={material.title}

            onChange={(event) =>

              onChange((current) => ({

                ...current,

                title: event.target.value,

              }))

            }

            placeholder="e.g. Introduction to cybersecurity"

            disabled={disabled}

          />

        </Field>



        <label className="training-builder__dropzone">

          <input

            type="file"

            accept={

              material.type === 'video'

                ? 'video/*'

                : material.type === 'pdf'

                  ? '.pdf,application/pdf'

                  : 'image/png,image/jpeg,image/webp,image/gif'

            }

            onChange={(event) => onFile(event.target.files?.[0])}

            disabled={disabled}

          />



          <span className="training-builder__dropzone-icon">

            <UploadCloud size={25} />

          </span>



          <strong>

            {material.file

              ? material.file.name

              : `Choose ${material.type === 'pdf' ? 'PDF' : material.type} file`}

          </strong>



          <small>

            {material.file

              ? `${(material.file.size / (1024 * 1024)).toFixed(2)} MB`

              : 'Click to browse and select a file'}

          </small>



          <em>Browse files</em>

        </label>
<div className="training-builder__link-field">
  <div className="training-builder__link-divider">
    <span>OR USE AN EXTERNAL LINK</span>
  </div>

  <Field
    label={`${material.type.toUpperCase()} URL`}
    hint={
      material.type === 'video'
        ? 'Paste a direct video URL or a supported YouTube/Vimeo link.'
        : material.type === 'pdf'
          ? 'Paste a publicly accessible PDF URL.'
          : 'Paste a publicly accessible image URL.'
    }
  >
    <input
      type="url"
      className="training-builder__input"
      value={material.url}
      disabled={disabled}
      placeholder={
        material.type === 'video'
          ? 'https://www.youtube.com/watch?v=...'
          : material.type === 'pdf'
            ? 'https://example.com/document.pdf'
            : 'https://example.com/image.jpg'
      }
      onChange={(event) => {
        const url = event.target.value;

        onChange((current) => ({
          ...current,
          url,
          file: null,
        }));
      }}
    />
  </Field>

  {material.url.trim() && (
    <div className="training-builder__link-preview">
      <CheckCircle2 size={17} />

      <span>
        External link added
      </span>

      <a
        href={material.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        Test link
        <ArrowUpRight size={14} />
      </a>
    </div>
  )}
</div>


        {preview && material.type === 'image' && (

          <img

            className="training-builder__image-preview"

            src={preview}

            alt="Selected material preview"

          />

        )}



        {preview && material.type === 'video' && (

          <video

            className="training-builder__video-preview"

            src={preview}

            controls

          />

        )}



        {material.file && material.type === 'pdf' && (

          <div className="training-builder__file-preview">

            <FileText size={23} />

            <span>

              <strong>{material.file.name}</strong>

              <small>PDF document selected</small>

            </span>

            <CheckCircle2 size={19} />

          </div>

        )}



        <div className="training-builder__material-questions">

          <div className="training-builder__material-question-heading">

            <div>

              <h4>Questions for this material</h4>

              <p>Optional knowledge checks related to this content.</p>

            </div>

            <span>{material.questions.length}</span>

          </div>



          <div className="training-builder__question-actions">

            <button

              type="button"

              onClick={() => onAddQuestion('multiple_choice')}

              disabled={disabled}

            >

              <Plus size={16} /> Multiple choice

            </button>



            <button

              type="button"

              onClick={() => onAddQuestion('true_false')}

              disabled={disabled}

            >

              <Plus size={16} /> True / False

            </button>

          </div>



          {material.questions.map((question, questionIndex) => (

            <QuestionEditor

              key={question.id}

              question={question}

              index={questionIndex}

              disabled={disabled}

              onChange={(updater) =>

                onUpdateQuestion(question.id, updater)

              }

              onRemove={() => onRemoveQuestion(question.id)}

            />

          ))}

        </div>

      </div>

    </section>

  );

}



/* =========================================================

   QUESTION EDITOR

========================================================= */



function QuestionEditor({

  question,

  index,

  disabled,

  onChange,

  onRemove,

}: {

  question: Question;

  index: number;

  disabled: boolean;

  onChange: (updater: (question: Question) => Question) => void;

  onRemove: () => void;

}) {

  const isTrueFalse = question.type === 'true_false';



  function changeType(type: QuestionType) {

    onChange((current) => ({

      ...current,

      type,

      options:

        type === 'true_false'

          ? ['True', 'False']

          : Array.from({ length: MIN_OPTIONS }, () => ''),

      correctAnswer: -1,

    }));

  }



  function removeOption(optionIndex: number) {

    onChange((current) => {

      if (current.options.length <= MIN_OPTIONS) return current;



      const options = current.options.filter(

        (_, index) => index !== optionIndex,

      );



      let correctAnswer = current.correctAnswer;



      if (correctAnswer === optionIndex) correctAnswer = -1;

      else if (correctAnswer > optionIndex) correctAnswer -= 1;



      return { ...current, options, correctAnswer };

    });

  }



  return (

    <article className="training-builder__question">

      <header>

        <strong>Question {index + 1}</strong>



        <button

          type="button"

          onClick={onRemove}

          disabled={disabled}

          aria-label="Remove question"

        >

          <Trash2 size={15} />

        </button>

      </header>



      <Field label="Question type" required>

        <select

          className="training-builder__input"

          value={question.type}

          onChange={(event) =>

            changeType(event.target.value as QuestionType)

          }

          disabled={disabled}

        >

          <option value="multiple_choice">Multiple choice</option>

          <option value="true_false">True / False</option>

        </select>

      </Field>



      <Field label="Question" required>

        <textarea

          className="training-builder__input training-builder__textarea"

          rows={2}

          value={question.prompt}

          onChange={(event) =>

            onChange((current) => ({

              ...current,

              prompt: event.target.value,

            }))

          }

          placeholder="Write your question..."

          disabled={disabled}

        />

      </Field>



      <div className="training-builder__answer-heading">

        <strong>Answer options</strong>

        <span>

          {isTrueFalse

            ? 'True / False'

            : `${question.options.length} options`}

        </span>

      </div>



      <div className="training-builder__options">

        {question.options.map((option, optionIndex) => (

          <div className="training-builder__option" key={optionIndex}>

            <span>

              {isTrueFalse

                ? option

                : String.fromCharCode(65 + optionIndex)}

            </span>



            {isTrueFalse ? (

              <div className="training-builder__fixed-answer">

                {option}

              </div>

            ) : (

              <input

                className="training-builder__input"

                value={option}

                onChange={(event) =>

                  onChange((current) => ({

                    ...current,

                    options: current.options.map((value, index) =>

                      index === optionIndex

                        ? event.target.value

                        : value,

                    ),

                  }))

                }

                placeholder={`Option ${optionIndex + 1}`}

                disabled={disabled}

              />

            )}



            {!isTrueFalse && question.options.length > MIN_OPTIONS && (

              <button

                type="button"

                onClick={() => removeOption(optionIndex)}

                disabled={disabled}

                aria-label="Remove option"

              >

                <X size={15} />

              </button>

            )}

          </div>

        ))}

      </div>



      {!isTrueFalse && (

        <button

          type="button"

          className="training-builder__add-option"

          onClick={() =>

            onChange((current) => ({

              ...current,

              options: [...current.options, ''],

            }))

          }

          disabled={disabled}

        >

          <Plus size={15} /> Add another option

        </button>

      )}



      <Field label="Correct answer" required>

        <select

          className="training-builder__input"

          value={

            question.correctAnswer < 0

              ? ''

              : question.correctAnswer

          }

          onChange={(event) =>

            onChange((current) => ({

              ...current,

              correctAnswer:

                event.target.value === ''

                  ? -1

                  : Number(event.target.value),

            }))

          }

          disabled={disabled}

        >

          <option value="">Choose correct answer</option>



          {question.options.map((option, optionIndex) => (

            <option key={optionIndex} value={optionIndex}>

              {isTrueFalse

                ? option

                : `${String.fromCharCode(65 + optionIndex)} — ${option || `Option ${optionIndex + 1}`}`}

            </option>

          ))}

        </select>

      </Field>



      {question.correctAnswer >= 0 && (

        <div className="training-builder__correct-indicator">

          <Check size={15} />

          Correct answer selected

        </div>

      )}

    </article>

  );

}



export default TrainingCreate;