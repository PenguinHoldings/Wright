declare module 'blob-stream' {
  const createStream: any
  export default createStream
}

declare module 'howler' {
  export class Howl {
    constructor(options: any)
    fade(...args: any[]): any
    once(...args: any[]): any
    play(...args: any[]): any
    playing(...args: any[]): any
    rate(...args: any[]): any
    state(...args: any[]): any
    stereo(...args: any[]): any
    stop(...args: any[]): any
    unload(...args: any[]): any
    volume(...args: any[]): any
  }
  export const Howler: any
}

declare module 'pdfkit' {
  const PDFDocument: any
  export default PDFDocument
}

declare module 'pdfkit/js/pdfkit.standalone' {
  const PDFDocument: any
  export default PDFDocument
}
