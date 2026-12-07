import { EmptyState, Loader } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component } from '@angular/core';
import { MySchedule, WeekSchedule } from '../schedule/week-schedule';

/** "Horario" of the student's own profile: their group's weekly schedule, as on /student/schedule. */
@Component({
  selector: 'app-student-schedule',
  imports: [EmptyState, Loader, WeekSchedule],
  template: `
    @if (schedule.isLoading() && !schedule.hasValue()) {
      <lib-loader />
    } @else if (schedule.error()) {
      <lib-empty-state title="No se pudo cargar el horario" description="Intenta de nuevo en unos minutos." icon="calendar-x" />
    } @else if (schedule.value(); as data) {
      @if (data.slots.length) {
        <app-week-schedule [slots]="data.slots" [now]="data.now" perspective="student" />
      } @else {
        <lib-empty-state
          title="Aún no hay horario"
          [description]="data.group ? 'Cuando la escuela publique el horario de ' + data.group.name + ' lo verás aquí.' : 'Aún no tienes un grupo asignado.'"
          icon="calendar-days"
        />
      }
    }
  `,
})
export class StudentSchedule {
  protected readonly schedule = httpResource<MySchedule>(() => ({ url: '/api/v1/groups-schedules/mine' }));
}
