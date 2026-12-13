/** One article line of the classroom delivery list (FR-STO-001.10, STO-001-S18). */
export class StoreClassroomListItem {
  quantity: number;

  productName: string;

  /** The size label, when the product has sizes. */
  variantLabel: string | null;
}

/** One order of the classroom delivery list. */
export class StoreClassroomListOrder {
  id: string;

  number: number;

  numberLabel: string;

  childFirstName: string;

  childLastName: string;

  items: StoreClassroomListItem[];

  /** The family's note. */
  notes: string | null;
}

/** The ready classroom orders of one group, by the child's surname then first name. */
export class StoreClassroomListGroup {
  name: string;

  orders: StoreClassroomListOrder[];
}

/** `GET store/admin/orders/classroom-list`: ready classroom orders grouped by group, in name order. */
export class StoreClassroomList {
  groups: StoreClassroomListGroup[];

  /** Orders across all groups. */
  total: number;
}
