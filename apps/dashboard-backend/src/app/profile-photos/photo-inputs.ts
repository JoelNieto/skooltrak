/** `POST /students/:id/photo/upload-url` and `POST /teachers/:id/photo/upload-url`. */
export class PhotoUploadUrlInput {
  /** `image/jpeg`, `image/png` or `image/webp`. */
  mimeType: string;
  /** Byte length of the file to upload (≤ 5 MB); signed into the upload URL. */
  size: number;
}

/** `PUT /students/:id/photo` and `PUT /teachers/:id/photo`. */
export class SetPhotoInput {
  /** The `storageKey` the upload-url call returned. */
  storageKey: string;
}

/** `POST /students/photo-urls`. */
export class StudentPhotoUrlsInput {
  studentIds: string[];
}
