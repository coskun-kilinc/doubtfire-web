import { Injectable } from '@angular/core';
import { CachedEntityService } from 'ngx-entity-service';
import API_URL from 'src/app/config/constants/apiURL';
import { Task, TestAttempt } from 'src/app/api/models/doubtfire-model';
import { Observable } from 'rxjs';
import { AppInjector } from 'src/app/app-injector';
import { DoubtfireConstants } from 'src/app/config/constants/doubtfire-constants';
import { AlertService } from 'src/app/common/services/alert.service';
import { HttpClient } from '@angular/common/http';

@Injectable()
export class TestAttemptService extends CachedEntityService<TestAttempt> {
  protected readonly endpointFormat =
    'projects/:project_id:/task_def_id/:task_def_id:/test_attempts';
  protected readonly latestCompletedEndpoint =
    this.endpointFormat + '/latest?completed=:completed:';

  constructor(httpClient: HttpClient) {
    super(httpClient, API_URL);

    this.mapping.addKeys(
      'id',
      'terminated',
      'completionStatus',
      'successStatus',
      'scoreScaled',
      'cmiDatamodel',
      'attemptedTime',
    );
  }

  public override createInstanceFrom(_json: object, constructorParams: Task): TestAttempt {
    return new TestAttempt(constructorParams);
  }

  public getLatestCompletedAttempt(task: Task): Observable<TestAttempt> {
    return this.get(
      {
        project_id: task.project.id,
        task_def_id: task.taskDefId,
        completed: true,
      },
      {
        endpointFormat: this.latestCompletedEndpoint,
        constructorParams: task,
      },
    );
  }

  public overrideSuccessStatus(testAttemptId: number, successStatus: boolean): void {
    const http = AppInjector.get(HttpClient);

    http
      .patch(
        `${AppInjector.get(DoubtfireConstants).API_URL}/test_attempts/${testAttemptId}?success_status=${successStatus}`,
        {},
      )
      .subscribe({
        next: (_data) => {
          (AppInjector.get(AlertService) as AlertService).success(
            'Attempt pass status successfully overridden.',
            6000,
          );
        },
        error: (message) => {
          (AppInjector.get(AlertService) as AlertService).error(message, 6000);
        },
      });
  }


  public terminateAttempt(testAttempt: TestAttempt): void {
    const http = AppInjector.get(HttpClient);

    if (testAttempt.terminated) {
      (AppInjector.get(AlertService) as AlertService).message(
        'Attempt has already been terminated.',
        6000,
      );
      return;
    }

    let datamodel: Record<string, unknown> = {};

    if (testAttempt.cmiDatamodel) {
      try {
        datamodel = JSON.parse(testAttempt.cmiDatamodel);
      } catch (error) {
        console.warn('Unable to parse SCORM datamodel when terminating attempt', error);
      }
    }

    datamodel['cmi.completion_status'] = 'completed';

    http
      .patch<TestAttempt>(
        `${AppInjector.get(DoubtfireConstants).API_URL}/test_attempts/${testAttempt.id}`,
        {
          terminated: true,
          cmi_datamodel: JSON.stringify(datamodel),
        },
      )
      .subscribe({
        next: (response) => {
          if (!response?.terminated) {
            (AppInjector.get(AlertService) as AlertService).message(
              'Attempt was not terminated. Refresh and try again.',
              6000,
            );
            return;
          }

          testAttempt.terminated = true;
          testAttempt.cmiDatamodel = response.cmiDatamodel;
          testAttempt.completionStatus = response.completionStatus;
          testAttempt.successStatus = response.successStatus;

          (AppInjector.get(AlertService) as AlertService).success(
            'Attempt successfully terminated.',
            6000,
          );
        },
        error: (message) => {
          (AppInjector.get(AlertService) as AlertService).error(message, 6000);
        },
      });
  }

  public deleteAttempt(testAttemptId: number): void {
    const http = AppInjector.get(HttpClient);

    http
      .delete(`${AppInjector.get(DoubtfireConstants).API_URL}/test_attempts/${testAttemptId}`, {})
      .subscribe({
        next: (_data) => {
          (AppInjector.get(AlertService) as AlertService).success(
            'Attempt successfully deleted.',
            6000,
          );
        },
        error: (message) => {
          (AppInjector.get(AlertService) as AlertService).error(message, 6000);
        },
      });
  }
}
