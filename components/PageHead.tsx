import { type Shot } from '@/lib/photos'

/** A photograph with the credit its licence asks for. */
export function Photo({ s, className = '', crop = 'aspect-4/3' }: { s: Shot; className?: string; crop?: string }) {
  return (
    <figure className={className}>
      <img src={s.src} alt={s.shows} className={`w-full rounded-[20px] object-cover ${crop}`} />
      <figcaption className="credit mt-2">{s.shows}. <a className="underline underline-offset-2 hover:text-ink" href={s.page} target="_blank" rel="noreferrer">Photo by {s.artist}, {s.license}</a></figcaption>
    </figure>
  )
}
/** The opening of a planning page: what it is for, beside a real place to go. */
export default function PageHead({ title, children, photo }: { title: React.ReactNode; children?: React.ReactNode; photo?: Shot }) {
  return (
    <div className="grid items-end gap-x-14 gap-y-8 md:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
      <div className="pb-2"><h1>{title}</h1>{children && <div className="mt-5 max-w-[34rem] text-lg text-mist">{children}</div>}</div>
      {photo && <Photo s={photo} crop="aspect-16/9" className="max-md:hidden" />}
    </div>
  )
}
