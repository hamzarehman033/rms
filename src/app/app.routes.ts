import { Routes } from "@angular/router";
import { AdminLayoutComponent, PublicLayoutComponent } from "@app/layouts";

export const routes: Routes = [
  {
    path: "",
    redirectTo: "auth/login",
    pathMatch: "full",
  },
  {
    path: "",
    component: AdminLayoutComponent,
    children: [
      {
        path: "dashboard",
        loadChildren: () =>
          import("./features/dashboard/dashboard.module").then(
            (m) => m.DashboardModule,
          ),
      },
      {
        path: "ehs",
        loadChildren: () =>
          import("./features/ehs/ehs.module").then((m) => m.EhsModule),
      },
      {
        path: "team-monitoring",
        loadChildren: () =>
          import("./features/team-monitoring/team-monitoring.module").then(
            (m) => m.TeamMonitoringModule,
          ),
      },
      {
        path: "security",
        loadChildren: () =>
          import("./features/security/security.module").then(
            (m) => m.SecurityModule,
          ),
      },
      {
        path: "alarm",
        loadChildren: () =>
          import("./features/alarm/alarm.module").then((m) => m.AlarmModule),
      },
      {
        path: "sites",
        loadChildren: () =>
          import("./features/sites/sites.module").then((m) => m.SitesModule),
      },
      {
        path: "telemetry",
        loadChildren: () =>
          import("./features/telemetry/telemetry.module").then(
            (m) => m.TelemetryModule,
          ),
      },
      {
        path: "reports",
        loadChildren: () =>
          import("./features/reports/reports.module").then(
            (m) => m.ReportsModule,
          ),
      },
      {
        path: "ai-analytics",
        loadChildren: () =>
          import("./features/ai-analytics/ai-analytics.module").then(
            (m) => m.AiAnalyticsModule,
          ),
      },
      {
        path: "locations",
        loadChildren: () =>
          import("./features/locations/locations.module").then(
            (m) => m.LocationsModule,
          ),
      },
      {
        path: "activities",
        loadChildren: () =>
          import("./features/activities/activities.module").then(
            (m) => m.ActivitiesModule,
          ),
      },
      {
        path: "site-dashboard",
        loadChildren: () =>
          import("./features/site-dashboard/site-dashboard.module").then(
            (m) => m.SiteDashboardModule,
          ),
      },
      {
        path: "ehs-details",
        loadChildren: () =>
          import("./features/ehs-details/ehs-details.module").then(
            (m) => m.EhsDetailsModule,
          ),
      },
      {
        path: "security-details",
        loadChildren: () =>
          import("./features/security-details/security-details.module").then(
            (m) => m.SecurityDetailsModule,
          ),
      },
      {
        path: "map-dashboard",
        loadChildren: () =>
          import("./features/map-dashboard/map-dashboard.module").then(
            (m) => m.MapDashboardModule,
          ),
      },
      // {
      //   path: "device-detail",
      //   loadChildren: () =>
      //     import("./features/site-dashboard/device-detail/device-detail.module").then(
      //       (m) => m.DeviceDetailModule,
      //     ),
      // },
      {
        path: "rules",
        loadChildren: () =>
          import("./features/rules/rules.module").then((m) => m.RulesModule),
      },
      {
        path: "data-sources",
        loadChildren: () =>
          import("./features/data-sources/data-sources.module").then(
            (m) => m.DataSourcesModule,
          ),
      },
      {
        path: "users",
        loadChildren: () =>
          import("./features/users/users.module").then((m) => m.UsersModule),
      },
      {
        path: "tenant",
        loadChildren: () =>
          import("./features/tenant/tenant.module").then((m) => m.TenantModule),
      },
      {
        path: "customer",
        loadChildren: () =>
          import("./features/customer/customer.module").then((m) => m.CustomerModule),
      },
      {
        path: "settings",
        loadChildren: () =>
          import("./features/settings/settings.module").then(
            (m) => m.SettingsModule,
          ),
      },
      {
        path: "profile",
        loadChildren: () =>
          import("./features/profile/profile.module").then(
            (m) => m.ProfileModule,
          ),
      },
    ],
  },
  {
    path: "auth",
    component: PublicLayoutComponent,
    children: [
      {
        path: "login",
        loadChildren: () =>
          import("./features/login/login.module").then((m) => m.LoginModule),
      },
    ],
  },
  {
    path: "**",
    redirectTo: "dashboard",
  },
];
