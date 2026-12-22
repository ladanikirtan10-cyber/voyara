import Profile from '@/components/Profile'
import { COUNTRIES } from '@/lib/geo'
export const metadata = { title: 'Profile' }
export default function Page() { return <Profile countries={COUNTRIES.map((c) => [c.code, c.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]))} /> }
