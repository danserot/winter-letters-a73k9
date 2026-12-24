export interface Chapter {
  id: number
  title: string
  opensAt: string
  available: boolean
}

export interface Schedule {
  now: string
  isPreview: boolean
  isRehearsal?: boolean
  chapters: Chapter[]
  familyAccess: boolean
  familyAccessConfigured: boolean
}

export interface ChapterContent extends Omit<Chapter, 'available'> {
  demo: boolean
  mediaRequiresAccess?: boolean
  letter: { paragraphs: string[] }
  riddle: string
  album?: { title: string; prompt: string }
  puzzle?: { url: string; alt: string; revealUrl: string }
  photos?: Array<{ url: string; caption: string; alt: string }>
  illustration?: { url: string; alt: string }
  video?: { url: string; type: string }
}
