import { Suspense } from 'react'
import Flights from '@/components/Flights'
export const metadata = { title: 'Flights' }
export default function Page() { return <Suspense><Flights /></Suspense> }
