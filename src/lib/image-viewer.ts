import { closeOnBack } from "./overlay-history"

let opener: ((img: HTMLImageElement) => void) | undefined

function ensureViewer() {
  if (opener) return opener
  const viewer = document.querySelector<HTMLDialogElement>(".image-viewer")
  if (!viewer) return undefined
  const enlarged = viewer.querySelector("img")!
  const close = viewer.querySelector("button")!
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")
  let previousOverflow = ""
  let source: HTMLImageElement | undefined

  // The enlarged image grows out of the one in the article and shrinks back
  // into it, so it's clear where it came from and where it went.
  const morph = (
    update: () => void | Promise<void>,
    from?: HTMLImageElement,
    to?: HTMLImageElement,
  ) => {
    if (
      !document.startViewTransition ||
      reducedMotion.matches ||
      !from ||
      !to
    ) {
      void update()
      return
    }
    from.style.viewTransitionName = "enlarged-image"
    const transition = document.startViewTransition(async () => {
      from.style.viewTransitionName = ""
      to.style.viewTransitionName = "enlarged-image"
      await update()
    })
    transition.finished.finally(() => {
      to.style.viewTransitionName = ""
    })
  }

  const resetDrag = () => {
    delete viewer.dataset.dragging
    enlarged.style.translate = ""
    enlarged.style.scale = ""
    viewer.style.removeProperty("--viewer-bg")
  }

  const shut = () => {
    if (!viewer.open) return
    morph(() => viewer.close(), enlarged, source)
  }

  const back = closeOnBack(viewer, shut)

  // Touch: pulling the image down dismisses it once dragged past 110px or
  // flicked down; a second pointer (pinch-zoom) cancels the drag cleanly.
  let drag:
    | { id: number; x: number; y: number; t: number; dy: number; v: number }
    | undefined
  let dragged = false
  let lastDragAt = 0

  viewer.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || !viewer.open || viewer.scrollTop > 0)
      return
    if ((event.target as Element).closest(".image-viewer-close")) return
    if (drag) {
      drag = undefined
      if (dragged) resetDrag()
      dragged = false
      return
    }
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      t: event.timeStamp,
      dy: 0,
      v: 0,
    }
    dragged = false
  })
  viewer.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return
    const dy = event.clientY - drag.y
    const dx = event.clientX - drag.x
    if (!dragged) {
      if (dy < 8 || Math.abs(dy) <= Math.abs(dx)) return
      viewer.setPointerCapture(drag.id)
      dragged = true
      viewer.dataset.dragging = ""
    }
    const dt = Math.max(1, event.timeStamp - drag.t)
    drag.v = (dy - drag.dy) / dt
    drag.dy = dy
    drag.t = event.timeStamp
    const pull = Math.max(0, dy)
    enlarged.style.translate = `0 ${dy > 0 ? dy : dy / 4}px`
    enlarged.style.scale = String(Math.max(0.86, 1 - pull / 1000))
    viewer.style.setProperty(
      "--viewer-bg",
      String(Math.max(0.15, 0.95 - pull / 400)),
    )
  })
  const release = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.id) return
    const { dy, v } = drag
    drag = undefined
    if (!dragged) return
    dragged = false
    lastDragAt = performance.now()
    if (event.type === "pointerup" && (dy > 110 || v > 0.5)) shut()
    else resetDrag()
  }
  viewer.addEventListener("pointerup", release)
  viewer.addEventListener("pointercancel", release)

  // Clicking anywhere, the picture included, puts it back.
  viewer.addEventListener("click", (event) => {
    if (performance.now() - lastDragAt < 400) return
    if (event.target !== close && !close.contains(event.target as Node)) shut()
  })
  close.addEventListener("click", shut)
  viewer.addEventListener("cancel", (event) => {
    event.preventDefault()
    shut()
  })
  viewer.addEventListener("close", () => {
    drag = undefined
    dragged = false
    resetDrag()
    document.documentElement.style.overflow = previousOverflow
    enlarged.removeAttribute("src")
  })

  opener = (img: HTMLImageElement) => {
    source = img
    enlarged.alt = img.alt
    morph(
      async () => {
        enlarged.src = img.src || img.currentSrc
        previousOverflow = document.documentElement.style.overflow
        viewer.showModal()
        document.documentElement.style.overflow = "hidden"
        back.opened()
        await enlarged.decode().catch(() => {})
      },
      img,
      enlarged,
    )
  }
  return opener
}

export function openImageViewer(img: HTMLImageElement) {
  ensureViewer()?.(img)
}
