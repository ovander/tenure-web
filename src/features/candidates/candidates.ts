// The candidate files of an asset (S22, tenure-api RENT-SPEC-023 slice 2,
// Q-145): the owner files each candidate, their people and income, their
// documents under the categories the law allows; the file shows its
// completeness and its ratio of income to rent, never a verdict. A decision
// rejects a file or chooses it into a draft lease; the documents are deleted
// on time, or at once on the owner's request.
import { api } from '@/api/client'
import type { Schemas } from '@/api/types'
import { param } from '@/features/params/store'

export type CandidateFile = Schemas['candidate.View']
export type FileInput = Schemas['candidate.FileInput']
export type Person = Schemas['candidate.PersonView']
export type PersonInput = Schemas['candidate.PersonInput']
export type Decision = Schemas['candidate.DecisionView']
export type LeaseTerms = Schemas['candidate.LeaseTerms']

// Category is a category of candidate.documents: its code, its label in
// French, and the kinds of document it takes (décret 2015-1437).
export interface Category {
  code: string
  label: string
  kinds?: string[]
}
export interface DocumentRules {
  categories: Category[]
  required: Record<string, string[]>
}

export async function listFiles(asset: string): Promise<CandidateFile[]> {
  return (await api.get<CandidateFile[]>(`/assets/${asset}/candidates`)).data
}
export async function getFile(id: string): Promise<CandidateFile> {
  return (await api.get<CandidateFile>(`/candidates/${id}`)).data
}
export async function createFile(asset: string, input: FileInput): Promise<CandidateFile> {
  return (await api.post<CandidateFile>(`/assets/${asset}/candidates`, input)).data
}
export async function updateFile(f: CandidateFile, input: FileInput): Promise<CandidateFile> {
  return (await api.put<CandidateFile>(`/candidates/${f.id}`, input, { ifMatch: f.version })).data
}
export async function eraseFile(id: string): Promise<void> {
  await api.del(`/candidates/${id}`)
}
export async function addPerson(file: string, input: PersonInput): Promise<CandidateFile> {
  return (await api.post<CandidateFile>(`/candidates/${file}/people`, input)).data
}
export async function updatePerson(p: Person, input: PersonInput): Promise<CandidateFile> {
  return (await api.put<CandidateFile>(`/candidate-people/${p.id}`, input, { ifMatch: p.version })).data
}
export async function removePerson(id: string): Promise<CandidateFile> {
  return (await api.del<CandidateFile>(`/candidate-people/${id}`)).data as CandidateFile
}
export async function addDocument(person: string, category: string, file: File): Promise<CandidateFile> {
  return (await api.upload<CandidateFile>(`/candidate-people/${person}/documents`, { category }, file)).data
}
export async function removeDocument(id: string): Promise<CandidateFile> {
  return (await api.del<CandidateFile>(`/candidate-documents/${id}`)).data as CandidateFile
}
export async function documentLink(id: string): Promise<{ url: string; expires_at: string }> {
  return (await api.get<{ url: string; expires_at: string }>(`/candidate-documents/${id}/content`)).data
}
export async function decide(id: string, decision: 'reject' | 'choose', lease?: LeaseTerms): Promise<Decision> {
  return (await api.post<Decision>(`/candidates/${id}/decision`, { decision, lease })).data
}

// documentRules are the categories in force today, from the API's legal
// parameters; none when the API has no candidate.documents.
export async function documentRules(asOf?: string): Promise<DocumentRules | undefined> {
  return param<DocumentRules>('candidate.documents', asOf)
}

// ratio is a ratio in basis points as a multiple of the rent, two decimals,
// rounded down as the API rounds it (30219 → 3.02); undefined without one.
export function ratio(bp: number | null | undefined): number | undefined {
  if (bp == null) return undefined
  return Math.floor(bp / 100) / 100
}

// missingIncome says why a ratio the API leaves out is missing when an income
// it adds up is not entered (Q-145): an applicant's, or for the ratio with the
// guarantors a guarantor's; undefined when there is a ratio, no rent or no
// applicant, where « — » says enough.
export function missingIncome(f: CandidateFile | null | undefined, withGuarantors: boolean): 'applicant' | 'guarantor' | undefined {
  const a = f?.assessment
  if (!f || !a || a.rent_cents == null) return undefined
  if ((withGuarantors ? a.with_guarantors_bp : a.ratio_bp) != null) return undefined
  const people = f.people ?? []
  if (!people.some((p) => p.role === 'applicant')) return undefined
  if (people.some((p) => p.role === 'applicant' && p.monthly_income_cents == null)) return 'applicant'
  if (withGuarantors && people.some((p) => p.role === 'guarantor' && p.monthly_income_cents == null)) return 'guarantor'
  return undefined
}

// categoryLabel is a category's label from the rules, or its code when the
// rules do not name it.
export function categoryLabel(rules: DocumentRules | undefined, code: string | undefined): string {
  return rules?.categories.find((c) => c.code === code)?.label ?? code ?? ''
}

// personName is a person's names as one line.
export function personName(p: { first_name?: string; last_name?: string }): string {
  return [p.first_name, p.last_name].filter(Boolean).join(' ')
}

// isOpen says a file can still change: neither decided nor erased.
export function isOpen(f: CandidateFile | null | undefined): boolean {
  return f?.state === 'open'
}
