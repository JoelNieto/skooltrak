export class AttendanceFilterInput {
    courseId: string;

    classGroupId?: string;

    startDate?: Date;

    endDate?: Date;

    skip?: number;

    take?: number;

    /** A column of ATTENDANCE_SORTS; anything else sorts newest first. */
    orderBy?: string;

    orderDirection?: 'asc' | 'desc';
}
