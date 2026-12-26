/** The page's side of cad.worker.ts: one worker per open drawing. */
import type { CadReply, CadRequest } from './cad.worker'
import type { DetectOptions } from './detect'

export type CadResult = Extract<CadReply, { detection: unknown }>['detection']

export class CadFile {
  private worker = new Worker(new URL('./cad.worker.ts', import.meta.url), { type: 'module' })
  private next = 1
  private waiting = new Map<number, { resolve: (r: CadResult) => void; reject: (e: Error) => void }>()

  constructor() {
    this.worker.onmessage = (e: MessageEvent<CadReply>) => {
      const w = this.waiting.get(e.data.id)
      this.waiting.delete(e.data.id)
      if ('error' in e.data) w?.reject(new Error(e.data.error))
      else w?.resolve(e.data.detection)
    }
    this.worker.onerror = () => {
      for (const w of this.waiting.values()) w.reject(new Error('We could not read this file on this device.'))
      this.waiting.clear()
    }
  }

  private ask(req: Omit<CadRequest, 'id'>, transfer: Transferable[] = []): Promise<CadResult> {
    const id = this.next++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.worker.postMessage({ id, ...req }, transfer)
    })
  }

  async open(file: File): Promise<CadResult> {
    const buf = await file.arrayBuffer()
    return this.ask({ open: buf }, [buf])
  }

  detect(options: DetectOptions): Promise<CadResult> {
    return this.ask({ options })
  }

  close(): void {
    this.worker.terminate()
  }
}
