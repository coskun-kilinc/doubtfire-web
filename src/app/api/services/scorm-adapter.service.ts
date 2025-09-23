import { Injectable } from '@angular/core';
import { UserService } from './user.service';
import API_URL from 'src/app/config/constants/apiURL';
import { ScormDataModel, ScormPlayerContext } from 'src/app/api/models/doubtfire-model';

@Injectable({
  providedIn: 'root',
})
export class ScormAdapterService {
  private dataModel: ScormDataModel;
  private context: ScormPlayerContext;
  private xhr: XMLHttpRequest;
  private terminationMonitorId?: number;
  public onTerminatedAttempt?: () => void;

  constructor(private userService: UserService) {
    this.dataModel = new ScormDataModel();
    this.context = new ScormPlayerContext(this.userService.currentUser);
    this.xhr = new XMLHttpRequest();
  }

  set projectId(projectId: number) {
    this.context.projectId = projectId;
  }

  set taskDefId(taskDefId: number) {
    this.context.taskDefId = taskDefId;
  }

  set mode(mode: 'browse' | 'normal' | 'review' | 'preview') {
    this.context.mode = mode;
  }

  set testAttemptId(testAttemptId: number) {
    this.context.attemptId = testAttemptId;
  }

  get state() {
    return this.context.state;
  }

  destroy() {
    this.dataModel = new ScormDataModel();
    this.context.state = 'Uninitialized';
    this.stopTerminationMonitor();
    this.onTerminatedAttempt = undefined;
  }

  Initialize(): string {
    // console.log('API_1484_11: Initialize');

    // TODO: error handling and reporting
    switch (this.context.state) {
      case 'Initialized':
        this.context.errorCode = 103;
        // console.log('Already Initialized');
        break;
      case 'Terminated':
        this.context.errorCode = 104;
        // console.log('Content Instance Terminated');
        break;
    }

    if (this.context.mode === 'review') {
      this.xhr.open('GET', `${API_URL}/test_attempts/${this.context.attemptId}/review`, false);
      this.xhr.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
      this.xhr.setRequestHeader('Username', this.context.user.username);

      this.xhr.send();
      // console.log(this.xhr.responseText);

      const reviewSession = JSON.parse(this.xhr.responseText);
      this.dataModel.restore(reviewSession.cmi_datamodel);
      // console.log(this.dataModel.dump());

      this.context.state = 'Initialized';
      return 'true';
    }

    // TODO: move this part into the player component
    this.xhr.open(
      'GET',
      `${API_URL}/projects/${this.context.projectId}/task_def_id/${this.context.taskDefId}/test_attempts/latest`,
      false,
    );
    this.xhr.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
    this.xhr.setRequestHeader('Username', this.context.user.username);

    let noTestFound = false;
    let startNewTest = false;

    this.xhr.onload = () => {
      if (this.xhr.status == 404) {
        noTestFound = true;
      }

      // if (this.xhr.status >= 200 && this.xhr.status < 400) {
      //   console.log('Retrieved the latest attempt.');
      // } else if (this.xhr.status == 404) {
      //   console.log('Not found.');
      //   noTestFound = true;
      // } else {
      //   console.error('Error saving DataModel:', this.xhr.responseText);
      // }
    };

    this.xhr.send();
    // console.log(this.xhr.responseText);

    if (!noTestFound) {
      const latestSession = JSON.parse(this.xhr.responseText);
      // console.log('Latest exam session:', latestSession);
      this.context.attemptId = latestSession.id;

      if (latestSession.completion_status || latestSession.terminated) {
        startNewTest = true;
      }
    } else {
      startNewTest = true;
    }

    if (!startNewTest) {
      this.xhr.open('PATCH', `${API_URL}/test_attempts/${this.context.attemptId}`, false);
      this.xhr.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
      this.xhr.setRequestHeader('Username', this.context.user.username);
      this.xhr.send();
      // console.log(this.xhr.responseText);

      const currentSession = JSON.parse(this.xhr.responseText);
      // console.log('Current exam session:', currentSession);
      this.context.attemptId = currentSession.id;

      if (currentSession.terminated) {
        this.notifyTerminatedAttempt();
        return 'false';
      }

      this.dataModel.restore(currentSession.cmi_datamodel);
      // console.log(this.dataModel.dump());
    } else {
      this.xhr.open(
        'POST',
        `${API_URL}/projects/${this.context.projectId}/task_def_id/${this.context.taskDefId}/test_attempts`,
        false,
      );
      this.xhr.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
      this.xhr.setRequestHeader('Username', this.context.user.username);
      this.xhr.send();
      // console.log(this.xhr.responseText);

      const currentSession = JSON.parse(this.xhr.responseText);
      // console.log('Current exam session:', currentSession);
      this.context.attemptId = currentSession.id;
      this.dataModel.restore(currentSession.cmi_datamodel);
      // console.log(this.dataModel.dump());

      this.persistCurrentDataModelSnapshot();
    }

    this.context.state = 'Initialized';
    this.context.errorCode = 0;
    this.startTerminationMonitor();
    return 'true';
  }

  Terminate(): string {
    // console.log('API_1484_11: Terminate');

    // TODO: error handling and reporting
    switch (this.context.state) {
      case 'Uninitialized':
        this.context.errorCode = 112;
        // console.log('Termination Before Initialization');
        break;
      case 'Terminated':
        this.context.errorCode = 113;
        // console.log('Termination After Termination');
        break;
    }

    this.xhr.open('PATCH', `${API_URL}/test_attempts/${this.context.attemptId}`, false);
    this.xhr.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
    this.xhr.setRequestHeader('Username', this.context.user.username);
    this.xhr.setRequestHeader('Content-Type', 'application/json');
    const requestData = {
      cmi_datamodel: JSON.stringify(this.dataModel.dump()),
      terminated: true,
    };
    this.xhr.send(JSON.stringify(requestData));
    // console.log(this.xhr.responseText);

    // all done, clearing datamodel and setting state to terminated
    this.dataModel = new ScormDataModel();
    this.context.state = 'Terminated';
    this.context.errorCode = 0;
    this.stopTerminationMonitor();
    return 'true';
  }

  GetValue(element: string): string {
    const value = this.dataModel.get(element);

    // TODO: error reporting
    // TODO: can't get until init is done
    switch (this.context.state) {
      case 'Uninitialized':
        this.context.errorCode = 122;
        // console.log('Retrieve Data Before Initialization');
        break;
      case 'Terminated':
        this.context.errorCode = 123;
        // console.log('Retrieve Data After Termination');
        break;
    }

    // console.log(`API_1484_11: GetValue:`, element, value);
    return value;
  }

  SetValue(element: string, value: any): string {
    // console.log(`API_1484_11: SetValue:`, element, value);

    // TODO: error reporting
    // TODO: can't set until init is done
    switch (this.context.state) {
      case 'Uninitialized':
        this.context.errorCode = 132;
        // console.log('Store Data Before Initialization');
        break;
      case 'Terminated':
        this.context.errorCode = 133;
        // console.log('Store Data After Termination');
        break;
    }

    this.dataModel.set(element, value);
    return 'true';
  }

  Commit(): string {
    // console.log('API_1484_11: Commit');

    // TODO: error reporting
    // TODO: can't commit until init is done
    switch (this.context.state) {
      case 'Uninitialized':
        this.context.errorCode = 142;
        // console.log('Commit Before Initialization');
        break;
      case 'Terminated':
        this.context.errorCode = 143;
        // console.log('Commit After Termination');
        break;
    }

    this.xhr.open('PATCH', `${API_URL}/test_attempts/${this.context.attemptId}`, true);
    this.xhr.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
    this.xhr.setRequestHeader('Username', this.context.user.username);
    this.xhr.setRequestHeader('Content-Type', 'application/json');
    const requestData = {
      cmi_datamodel: JSON.stringify(this.dataModel.dump()),
    };

    // this.xhr.onload = () => {
    //   if (this.xhr.status >= 200 && this.xhr.status < 400) {
    //     console.log('DataModel saved successfully.');
    //   } else {
    //     console.error('Error saving DataModel:', this.xhr.responseText);
    //   }
    // };

    // this.xhr.onerror = () => {
    //   console.error('Request failed.');
    // };

    this.xhr.send(JSON.stringify(requestData));
    this.context.errorCode = 0;
    return 'true';
  }

  GetLastError(): string {
    const lastError = this.context.errorCode.toString();
    // if (lastError !== '0') {
    //   console.log(`API_1484_11: GetLastError: ${lastError}`);
    // }
    return lastError;
  }

  GetErrorString(errorCode: string): string {
    const errorString = this.context.getErrorMessage(errorCode);
    // console.log(`API_1484_11: GetErrorString:`, errorCode, errorString);
    return errorString;
  }

  GetDiagnostic(errorCode: string): string {
    // TODO: implement this
    // console.log(`API_1484_11: GetDiagnostic:`, errorCode);
    return 'GetDiagnostic is currently not implemented';
  }

  private notifyTerminatedAttempt(): void {
    if (this.context.state === 'Terminated') {
      if (this.onTerminatedAttempt) {
        const callback = this.onTerminatedAttempt;
        this.onTerminatedAttempt = undefined;
        callback();
      }
      return;
    }

    this.stopTerminationMonitor();
    this.context.state = 'Terminated';
    this.context.errorCode = 104;
    this.dataModel = new ScormDataModel();

    if (this.onTerminatedAttempt) {
      const callback = this.onTerminatedAttempt;
      this.onTerminatedAttempt = undefined;
      callback();
      return;
    }

    window.alert('This SCORM attempt has been terminated. This window will now close.');
    const fallbackWindow = window.open('', '_self');
    fallbackWindow?.close();
    window.close();
  }

  /**
   * NOTE: Blocking version of `Commit`.
   * Runs immediately after creating a fresh attempt.
   * Prevents students from starting another attempt before the player writes anything.
   */
  private persistCurrentDataModelSnapshot(): void {
    if (!this.context.attemptId) return;

    const snapshotRequest = new XMLHttpRequest();
    snapshotRequest.open('PATCH', `${API_URL}/test_attempts/${this.context.attemptId}`, false);
    snapshotRequest.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
    snapshotRequest.setRequestHeader('Username', this.context.user.username);
    snapshotRequest.setRequestHeader('Content-Type', 'application/json');
    const requestData = {
      cmi_datamodel: JSON.stringify(this.dataModel.dump()),
    };
    snapshotRequest.send(JSON.stringify(requestData));
  }

  private startTerminationMonitor(): void {
    if (this.context.mode !== 'normal') return;
    this.stopTerminationMonitor();

    this.terminationMonitorId = window.setInterval(() => {
      if (!this.context.attemptId || this.context.state !== 'Initialized') return;

      const statusRequest = new XMLHttpRequest();
      statusRequest.open(
        'GET',
        `${API_URL}/projects/${this.context.projectId}/task_def_id/${this.context.taskDefId}/test_attempts/latest`,
        true,
      );
      statusRequest.setRequestHeader('Auth-Token', this.context.user.authenticationToken);
      statusRequest.setRequestHeader('Username', this.context.user.username);
      statusRequest.onload = () => {
        if (statusRequest.status === 200) {
          try {
            const latest = JSON.parse(statusRequest.responseText);
            if (latest && latest.id === this.context.attemptId && latest.terminated) {
              this.notifyTerminatedAttempt();
            }
          } catch (_error) {
            // swallow JSON parse issues to avoid interrupting the session
          }
        } else if (statusRequest.status === 404) {
          this.notifyTerminatedAttempt();
        }
      };
      statusRequest.onerror = () => {
        // network issue detected, stop monitoring on failure to avoid noise
        this.stopTerminationMonitor();
      };
      statusRequest.send();
    }, 5000);
  }

  private stopTerminationMonitor(): void {
    if (this.terminationMonitorId !== undefined) {
      window.clearInterval(this.terminationMonitorId);
      this.terminationMonitorId = undefined;
    }
  }
}
