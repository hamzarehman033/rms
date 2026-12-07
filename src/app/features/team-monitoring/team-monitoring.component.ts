import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, interval, of } from 'rxjs';
import { catchError, finalize } from 'rxjs/operators';
import { Activity, ActivityService } from '../../core/services/activity.service';
import { CustomerService } from '../../core/services/customer.service';
import { DevicesService } from '../../core/services/devices.service';
import { LocationsService } from '../../core/services/locations.service';
import { SiteAccessService } from '../../core/services/site-access.service';
import { AiVisionEventSummary, VisionService } from '../../core/services/vision.service';

type TimeSpan = '1d' | '1w' | '1m';
type VisitTab = 0 | 1 | 2;

interface FilterOption {
  id: string;
  name: string;
  children?: any[];
}

interface SiteInfo {
  id: number;
  name: string;
  code: string;
  regionId: string;
  subRegionId: string;
  zoneId: string;
  regionName: string;
  zoneName: string;
}

interface VisitRow extends Activity {
  id: number;
  siteName: string;
  siteCode: string;
  regionName: string;
  zoneName: string;
  statusLabel: string;
  statusTone: string;
  rank: number;
  sortAt: number;
}

interface TeamMovement {
  team: string;
  persons: number;
  stops: VisitRow[];
}

const REFRESH_MS = 60_000;
// describeActivity ranks: 0 attention, 1 NOC started, 2 in scheduled window, 3 upcoming, 5 finished.
const ONGOING_MAX_RANK = 2;
const UPCOMING_RANK = 3;
const HISTORY_RANK = 5;

@Component({
  selector: 'app-team-monitoring',
  standalone: false,
  templateUrl: './team-monitoring.component.html',
  styleUrls: ['../ehs/ehs.component.css', './team-monitoring.component.css'],
})
export class TeamMonitoringComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  isLoading = false;
  isLoadingEvents = false;

  timeSpan: TimeSpan = '1d';
  readonly timeSpanOptions: Array<{ value: TimeSpan; label: string }> = [
    { value: '1d', label: 'Events: Last 24 hours' },
    { value: '1w', label: 'Events: Last 7 days' },
    { value: '1m', label: 'Events: Last 30 days' },
  ];

  regionOptions: FilterOption[] = [];
  subRegionOptions: FilterOption[] = [];
  zoneOptions: FilterOption[] = [];
  selectedRegion = '';
  selectedSubRegion = '';
  selectedZone = '';

  visitTab: VisitTab = 0;
  historySearch = '';

  // Data shown on the page (after location filter)
  visits: VisitRow[] = [];
  ongoingVisits: VisitRow[] = [];
  todayVisits: VisitRow[] = [];
  upcomingVisits: VisitRow[] = [];
  historyVisits: VisitRow[] = [];
  teamMovements: TeamMovement[] = [];
  restrictedZoneEvents = 0;
  restrictedZoneSites = 0;
  teamActivityEvents = 0;

  private sites = new Map<number, SiteInfo>();
  private activities: Activity[] = [];
  private eventSummary: AiVisionEventSummary[] = [];
  private appliedRegion = '';
  private appliedSubRegion = '';
  private appliedZone = '';

  constructor(
    private activityService: ActivityService,
    private devicesService: DevicesService,
    private locationsService: LocationsService,
    private customerService: CustomerService,
    private visionService: VisionService,
    private siteAccess: SiteAccessService,
  ) {}

  ngOnInit(): void {
    this.customerService.activeCustomer$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(customer => {
        if (customer?.id) {
          this.loadLocationTree();
          this.loadAll();
        }
      });

    // Statuses depend on the clock, so refresh data and statuses every minute.
    interval(REFRESH_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.loadAll(true));
  }

  // ── Loading ──

  loadAll(silent = false): void {
    if (!silent) this.isLoading = true;

    forkJoin({
      devices: this.devicesService.getDevices().pipe(catchError(() => of(null))),
      activities: this.activityService.getActivities({
        pagesize: 1000,
        pagenumber: 1,
        filters: [{ key: 'isActive', value: true, operator: 'equals' }],
      }).pipe(catchError(() => of(null))),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => (this.isLoading = false)),
      )
      .subscribe(({ devices, activities }) => {
        if (devices) this.sites = this.toSiteMap(devices);
        if (activities) {
          const list = activities?.data?.pageData ?? [];
          this.activities = Array.isArray(list) ? list.map((a: any) => this.toActivity(a)) : [];
        }
        this.rebuild();
      });

    this.loadEvents(silent);
  }

  loadEvents(silent = false): void {
    if (!silent) this.isLoadingEvents = true;
    this.visionService
      .getEventSummary(this.timeSpan)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of(null)),
        finalize(() => (this.isLoadingEvents = false)),
      )
      .subscribe(summary => {
        if (summary) this.eventSummary = summary;
        this.rebuild();
      });
  }

  private loadLocationTree(): void {
    this.locationsService
      .getLocationTree()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const tree = response?.data ?? response ?? [];
          this.regionOptions = (Array.isArray(tree) ? tree : [])
            .filter((region: any) => region?.id != null)
            .map((region: any) => this.toOption(region));
        },
        error: () => (this.regionOptions = []),
      });
  }

  // ── Filters ──

  setRegion(value: string): void {
    this.selectedRegion = value || '';
    this.subRegionOptions = this.findChildren(this.regionOptions, this.selectedRegion);
    this.selectedSubRegion = '';
    this.zoneOptions = [];
    this.selectedZone = '';
  }

  setSubRegion(value: string): void {
    this.selectedSubRegion = value || '';
    this.zoneOptions = this.findChildren(this.subRegionOptions, this.selectedSubRegion);
    this.selectedZone = '';
  }

  setTimeSpan(value: TimeSpan): void {
    this.timeSpan = value;
    this.loadEvents();
  }

  applyFilters(): void {
    this.appliedRegion = this.selectedRegion;
    this.appliedSubRegion = this.selectedSubRegion;
    this.appliedZone = this.selectedZone;
    this.rebuild();
  }

  // ── View helpers ──

  get visibleVisits(): VisitRow[] {
    if (this.visitTab === 1) return this.todayVisits;
    if (this.visitTab === 2) return this.upcomingVisits;
    return this.ongoingVisits;
  }

  get filteredHistory(): VisitRow[] {
    const term = this.historySearch.trim().toLowerCase();
    if (!term) return this.historyVisits;
    return this.historyVisits.filter(v =>
      [v.name, v.team, v.siteName, v.siteCode, v.description].some(text => String(text ?? '').toLowerCase().includes(term)),
    );
  }

  get teamsOnSite(): number {
    return new Set(this.ongoingVisits.map(v => v.team.toLowerCase())).size;
  }

  get personsOnSite(): number {
    return this.ongoingVisits.reduce((sum, v) => sum + (Number(v.persons) || 0), 0);
  }

  get sitesWithTeams(): number {
    return new Set(this.ongoingVisits.map(v => v.deviceId)).size;
  }

  get timeSpanText(): string {
    return this.timeSpan === '1w' ? 'last 7 days' : this.timeSpan === '1m' ? 'last 30 days' : 'last 24 hours';
  }

  teamEventCount(deviceId: number): number {
    return this.eventSummary.find(s => Number(s.deviceId) === Number(deviceId))?.teamActivityCount ?? 0;
  }

  formatTime(value: string): string {
    return value ? String(value).slice(0, 5) : '-';
  }

  // ── Building the view ──

  private rebuild(): void {
    const siteIds = this.filteredSiteIds();
    const inFilter = (deviceId: number) => !siteIds || siteIds.has(Number(deviceId));

    this.visits = this.activities.filter(a => inFilter(a.deviceId)).map(a => this.toVisit(a));

    const byTime = (a: VisitRow, b: VisitRow) => a.sortAt - b.sortAt || a.id - b.id;
    this.ongoingVisits = this.visits.filter(v => v.rank <= ONGOING_MAX_RANK).sort((a, b) => a.rank - b.rank || byTime(a, b));
    this.todayVisits = this.visits.filter(v => this.isToday(v.date)).sort((a, b) => this.startKey(a).localeCompare(this.startKey(b)));
    this.upcomingVisits = this.visits.filter(v => v.rank === UPCOMING_RANK).sort(byTime);
    this.historyVisits = this.visits
      .filter(v => v.rank === HISTORY_RANK)
      .sort((a, b) => this.startKey(b).localeCompare(this.startKey(a)));
    this.teamMovements = this.buildTeamMovements(this.todayVisits);

    const events = this.eventSummary.filter(s => inFilter(s.deviceId));
    this.restrictedZoneEvents = events.reduce((sum, s) => sum + (s.restrictedZoneCount || 0), 0);
    this.restrictedZoneSites = events.filter(s => s.restrictedZoneCount > 0).length;
    this.teamActivityEvents = events.reduce((sum, s) => sum + (s.teamActivityCount || 0), 0);
  }

  /** Today's visits per team, in time order, to show where each team goes. */
  private buildTeamMovements(today: VisitRow[]): TeamMovement[] {
    const groups = new Map<string, TeamMovement>();
    today.forEach(visit => {
      const key = visit.team.trim().toLowerCase();
      const group = groups.get(key) ?? { team: visit.team, persons: 0, stops: [] };
      group.stops.push(visit);
      group.persons = Math.max(group.persons, Number(visit.persons) || 0);
      groups.set(key, group);
    });
    return [...groups.values()].sort((a, b) => a.team.localeCompare(b.team));
  }

  /** Site ids that match the applied location filter, or null when no filter is set. */
  private filteredSiteIds(): Set<number> | null {
    if (!this.appliedRegion && !this.appliedSubRegion && !this.appliedZone) return null;
    const ids = new Set<number>();
    this.sites.forEach(site => {
      if (this.appliedRegion && site.regionId !== this.appliedRegion) return;
      if (this.appliedSubRegion && site.subRegionId !== this.appliedSubRegion) return;
      if (this.appliedZone && site.zoneId !== this.appliedZone) return;
      ids.add(site.id);
    });
    return ids;
  }

  private toVisit(activity: Activity): VisitRow {
    const site = this.sites.get(Number(activity.deviceId));
    const status = this.siteAccess.describeActivity(activity);
    return {
      ...activity,
      id: Number(activity.id),
      siteName: site?.name ?? `Site ${activity.deviceId}`,
      siteCode: site?.code ?? '',
      regionName: site?.regionName ?? '',
      zoneName: site?.zoneName ?? '',
      statusLabel: status.label,
      statusTone: status.tone,
      rank: status.rank,
      sortAt: status.sortAt,
    };
  }

  private toActivity(item: any): Activity {
    return {
      id: Number(item?.id),
      deviceId: Number(item?.deviceId) || 0,
      name: item?.name || 'Unknown',
      description: item?.description || '',
      date: item?.date ? String(item.date).slice(0, 10) : '',
      startTime: item?.startTime || '',
      endTime: item?.endTime || '',
      team: item?.team || '-',
      persons: item?.persons ?? 0,
      isActive: item?.isActive ?? true,
    };
  }

  private toSiteMap(response: any): Map<number, SiteInfo> {
    const list = response?.data?.pageData ?? response?.data ?? response ?? [];
    const map = new Map<number, SiteInfo>();
    (Array.isArray(list) ? list : []).forEach((d: any) => {
      const id = Number(d?.id);
      if (!Number.isFinite(id) || id <= 0) return;
      map.set(id, {
        id,
        name: String(d?.name ?? d?.siteName ?? `Site ${id}`),
        code: String(d?.code ?? ''),
        regionId: String(d?.regionId ?? ''),
        subRegionId: String(d?.subRegionId ?? ''),
        zoneId: String(d?.zoneId ?? ''),
        regionName: String(d?.regionName ?? ''),
        zoneName: String(d?.zoneName ?? ''),
      });
    });
    return map;
  }

  private toOption(node: any): FilterOption {
    return { id: String(node?.id ?? ''), name: String(node?.name ?? ''), children: node?.children ?? [] };
  }

  private findChildren(options: FilterOption[], id: string): FilterOption[] {
    const parent = options.find(option => option.id === id);
    return (parent?.children ?? []).map((child: any) => this.toOption(child));
  }

  private startKey(visit: VisitRow): string {
    return `${visit.date}T${visit.startTime}`;
  }

  private isToday(date: string): boolean {
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return date === today;
  }
}
