import { Role } from "src/types/roles/role";
import { MenuItem } from "src/components/ui/AppHeaderMenu/AppHeaderMenu";
import { PERMISSIONS } from "src/types/roles/permissions";

export type SettingsActionType = "SETTINGS" | "CONTROL PANEL";

export interface RoleConfig {
  dashboardText: string;
  dashboardHref: string;
  showNotifications?: boolean;
  settingsHref: string;
  settingsAction: SettingsActionType;
  menuItems: MenuItem[];
  statCards?: StatConfig[];
  clientInfoCardTitle: string,
  clientInfoCardMessage: string,
  AdminCPStatCards?: StatConfig[];
  BookingStatCards?: StatConfig[];
  DeliveryStatCards?: StatConfig[];
}

export interface InfoHeaderConfig {
  title: string;
  subheading: string;
}

export interface StatConfig {
  title: string;
  key: string;
}

export const roleConfig: Record<Role, RoleConfig> = {
  [Role.ADMIN]: {
    dashboardText: "Admin Dashboard",
    dashboardHref: "/admin/dashboard",
    showNotifications: true,
    settingsHref: "/admin/controlpanel/reports-analysis",
    settingsAction: "CONTROL PANEL",
    menuItems: [
      {label: "Overview", key: "overview"},
      {label: "Bookings", key: "bookings", permission: PERMISSIONS.BOOKING.VIEW},
      {label: "Delivery", key: "delivery"},
      {label: "Payment", key: "payment", permission: PERMISSIONS.PAYMENT.VIEW},
      //{label: "Chat", key: "chat"},
      // {label: "Ratings", key: "ratings"},
      {label: "Calendar", key: "calendar", permission: PERMISSIONS.CALENDAR.VIEW}
    ],
    statCards: [
      {title: "Today's Revenue", key: "dailyRevenue"},
      {title: "Active Bookings", key: "activeBookings"},
      {title: "Total Active Client", key: "activeClient"},
      {title: "Today's Bookings", key: "dailyBookings"}
    ],
    clientInfoCardTitle : "Customers",
    clientInfoCardMessage: "All Customers with bookings",
    AdminCPStatCards: [
      {title: "Total Revenue", key: "totalRevenue"},
      {title: "Total Staff", key: "totalStaff"},
      {title: "Total Users", key: "totalUsers"},
      {title: "Total Fulfilled Bookings", key: "totalFulfilledBookings"},
    ],
    BookingStatCards: [
      {title: "Today's Bookings", key: "dailyBookings"},
      {title: "In Progress", key: "inprogressBookings"},
      {title: "Confirmed Bookings", key: "confirmedBookings"},
      {title: "Pending Bookings", key: "pendingBookings"},
      {title: "Today's Fulfilled Orders", key: "dailyFulfilledOrders"}
    ],
    DeliveryStatCards: [
      {title: "Pending DoorStep Deliveries", key: "pendingDoorStepDeliveries"},
      {title: "Pending Bulk Deliveries", key: "pendingBulkDeliveries"},
      {title: "Pending DoorStep Pickups", key: "pendingDoorStepPickups"},
      {title: "Pending Bulk Pickups", key: "pendingBulkPickups"},
    ]
  },
  [Role.STAFF]: {
    dashboardText: "Staff Dashboard",
    dashboardHref: "/staff/dashboard",
    showNotifications: true,
    settingsHref: "/staff/dashboard#settings",
    settingsAction: "SETTINGS",
    menuItems: [
      {label: "Overview", key: "overview"},
      {label: "Bookings", key: "bookings", permission: PERMISSIONS.BOOKING.VIEW},
      {label: "Delivery", key: "delivery"},
      {label: "Payment", key: "payment", permission: PERMISSIONS.PAYMENT.VIEW},
      {label: "Settings", key: "settings"},
      {label: "Calendar", key: "calendar", permission: PERMISSIONS.CALENDAR.VIEW},
      {label: "Services", key: "services", permission: PERMISSIONS.SERVICE.VIEW},
      {label: "Promo", key: "promotions"},
    ],
    statCards: [
      {title: "Bookings Assigned to You", key: "assignedBookings"},
      {title: "Customers Assigned to You", key: "assignedCustomers"},
      {title: "Today's Assigned Bookings", key: "dailyBookings"}
    ],
    clientInfoCardTitle : "Customers Assigned",
    clientInfoCardMessage: "Customers with bookings assigned to you",
    BookingStatCards: [
      {title: "Your Daily (Paid) Assigned Bookings", key: "dailyBookings"},
      {title: "Confirmed Bookings Assigned to You", key: "confirmedBookings"},
      {title: "Your In-Progress Orders", key: "inprogressBookings"},
      {title: "Pending (Unpaid) Bookings Assigned to You", key: "pendingBookings"},
      {title: "Your Daily Fulfilled Orders", key: "dailyFulfilledOrders"}
    ],
    DeliveryStatCards: [
      {title: "Pending DoorStep Deliveries", key: "pendingDoorStepDeliveries"},
      {title: "Pending Bulk Deliveries", key: "pendingBulkDeliveries"},
      {title: "Pending DoorStep Pickups", key: "pendingDoorStepPickups"},
      {title: "Pending Bulk Pickups", key: "pendingBulkPickups"},
    ]
  },
};
