/** A chosen file that claims to be `size` bytes. */
export function fileOf(name: string, size = 3, type = 'application/pdf'): File {
  const file = new File(['abc'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}
