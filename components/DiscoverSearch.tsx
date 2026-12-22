'use client'
import { useRouter } from 'next/navigation'
import { PlaceSearch } from './ui'
export default function DiscoverSearch() { const r = useRouter(); return <PlaceSearch big onPick={(h) => r.push(h.href)} /> }
