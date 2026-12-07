import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TableModule } from 'primeng/table';
import { TeamMonitoringComponent } from './team-monitoring.component';

const routes: Routes = [
  {
    path: '',
    component: TeamMonitoringComponent,
  },
];

@NgModule({
  declarations: [TeamMonitoringComponent],
  imports: [
    CommonModule,
    RouterModule.forChild(routes),
    FormsModule,
    TableModule,
  ],
})
export class TeamMonitoringModule {}
