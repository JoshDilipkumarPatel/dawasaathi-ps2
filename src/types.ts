export type Country = 'IN' | 'AU' | 'GB' | 'US'
export type Sex = 'male' | 'female' | 'other'
export type Salt = { name: string; amount: number; unit: string }
export type Brand = {
  name: string
  salts: Salt[]
  aliases?: string[]
  source?: string
  origin?: Country
  hindi?: string
  form?: string
}
export type Profile = {
  name: string
  age: number
  sex?: Sex
  city: string
  country?: Country
  kidney: boolean
  liver: boolean
  pregnant: boolean
  conditions?: string[]
  allergies?: string[]
  familyDoctor?: Doctor
}
export type Doctor = {
  id?: string
  name?: string
  phone?: string
  specialty?: string
}
export type LabReport = {
  id: string
  name: string
  date: string
  reportDate?: string
  photo?: string
  doctor?: Doctor
  sex?: Sex
  domains?: string[]
  findings: string[]
  conditions: string[]
  kidney?: boolean
  liver?: boolean
  pregnant?: boolean
}
export type Medicine = {
  id: string
  rx: string
  through?: string
  added?: { day: string; minutes: number }
  photo?: string
  brand: Brand
  dose: number
  times: string[] // 24-hour HH:mm
  note: string
}
export type Finding = {
  id: string
  kind: 'duplicate' | 'limit' | 'interaction' | 'profile'
  severity: 'high' | 'moderate'
  title: string
  titleHi: string
  reason: string
  reasonHi: string
  medicineIds: string[]
  source?: string
  total?: number
  limit?: number
  unit?: string
  salt?: string
}
export type Reading = {
  crop: string
  raw: string
  name: string
  strength: string
  dose: number | null
  times: string[]
  note: string
}
