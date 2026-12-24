import type { Ref } from 'react'

export function EnvelopeBack({ ref, riddle, letterOpen, onClose }: {
  ref: Ref<HTMLDialogElement>
  riddle: string
  letterOpen: boolean
  onClose: () => void
}) {
  return (
    <dialog ref={ref} className="riddle-back" aria-labelledby="riddle-title" onClose={onClose}>
      <div className="riddle-paper">
        <h2 id="riddle-title" tabIndex={-1}>Исправление адреса</h2>
        <p>{riddle}</p>
        <button className="riddle-return" type="button"
          onClick={(event) => event.currentTarget.closest('dialog')?.close()}>
          {letterOpen ? 'Вернуться к письму' : 'Вернуться к конверту'}
        </button>
      </div>
    </dialog>
  )
}
