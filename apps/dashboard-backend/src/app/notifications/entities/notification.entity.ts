/** Responses of `/v1/notifications` (ASM-001-S08). */
export class NotificationItem {
  id: string;
  /**
   * e.g. `LOW_GRADE_HOMEROOM`, `UNPUBLISHED_GRADES_REMINDER`, `JOIN_REQUEST`; a guardian's: `DIRECT_MESSAGE`,
   * `CHANNEL_CONFIRMATION`, `ATTENDANCE_RECORDED`, `GRADE_PUBLISHED` (MOB-003-S05).
   */
  type: string;
  title: string;
  message: string;
  read: boolean;
  relatedId: string | null;
  createdAt: string;
  /** MOB-003-S05: the school it comes from (the child's school, else the organization); null for older ones. */
  school: NotificationSchool | null;
  /** MOB-003-S05: the child it is about, for a guardian's notifications. */
  student: NotificationStudent | null;
  /** MOB-003-S05: where opening it leads: a web path with `?org=`; null when it leads nowhere. */
  link: string | null;
}

export class NotificationSchool {
  /** The organization, for switching to it (MOB-001 FR .7). */
  organizationId: string;
  name: string;
}

export class NotificationStudent {
  id: string;
  name: string;
}

export class NotificationList {
  /** Newest first. */
  notifications: NotificationItem[];
  /** All of the caller's unread notifications, not only those listed. */
  unread: number;
}
