import { Suspense } from 'react'
import Budget from '@/components/Budget'
export const metadata = { title: 'Budget' }
export default function Page() { return <Suspense><Budget /></Suspense> }
