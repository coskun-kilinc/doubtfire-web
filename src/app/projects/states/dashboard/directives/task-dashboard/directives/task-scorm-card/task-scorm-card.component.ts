import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { Task, User, UserService, TestAttempt, TestAttemptService } from 'src/app/api/models/doubtfire-model';
import { ScormExtensionModalService } from 'src/app/common/modals/scorm-extension-modal/scorm-extension-modal.service';
import { map, take } from 'rxjs/operators';
import { Observable, firstValueFrom } from 'rxjs';

@Component({
  selector: 'f-task-scorm-card',
  templateUrl: './task-scorm-card.component.html',
  styleUrls: ['./task-scorm-card.component.scss'],
})
export class TaskScormCardComponent implements OnChanges {
  @Input() task: Task;
  attemptsLeft: number;
  isPassed: boolean;
  user: User;
  currentAttempt?: TestAttempt;

  private launchingScorm: boolean = false;

  constructor(
    private extensions: ScormExtensionModalService,
    private userService: UserService,
    private testAttemptService: TestAttemptService,
  ) {
    this.user = this.userService.currentUser;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes.task && changes.task.currentValue && changes.task.currentValue.scormEnabled) {
      this.attemptsLeft = undefined;
      this.isPassed = undefined;

      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      this.task?.fetchTestAttempts().subscribe((_) => {
        this.getAttemptsLeft();
        if (this.task.latestCompletedTestAttempt) this.isPassed = this.task.scormPassed;
      });
    }
  }

  private refreshAttempts$() { this.task.testAttemptCache?.clear(); return this.task.fetchTestAttempts(); }


  getAttemptsLeft(): void {
    if (this.task.definition.scormAttemptLimit != 0) {
      const attempts = this.task.testAttemptCache.currentValues;
      let count = attempts.length;
      if (count > 0 && attempts[0].terminated === false) count--;
      this.attemptsLeft =
        this.task.definition.scormAttemptLimit + this.task.scormExtensions - count;
    }
  }

  isNotStudent(): boolean {
    return this.user !== this.task.project.student;
  }

  hasOpenAttempt$(): Observable<boolean> {
    return this.task.fetchTestAttempts().pipe(
      map(atts => {
        this.currentAttempt = atts.find(a => !a.terminated);
        const open = !!this.currentAttempt;
        return open;
      })
    );
  }

  async launchScormPlayer(): Promise<void> {
    if (this.launchingScorm) return;
    this.launchingScorm = true;
    try {
      const open = await firstValueFrom(this.hasOpenAttempt$());
      if (open) {
        return;
      }
      this.task.launchScormPlayer(); // runs only after fresh check
      this.refreshAttempts$();
    }
    finally {
      this.launchingScorm = false;
    }
  }

  /* launchScormPlayer(): void {
    this.hasOpenAttempt$().pipe(take(1)).subscribe(open => {
      if (open) {
        console.debug('Open attempt detected.');
        return;
      }
      this.task.launchScormPlayer();
    });
  } */

  reviewLatestCompletedAttempt(): void {
    this.task.latestCompletedTestAttempt.review();
  }

  requestExtraAttempt(): void {
    this.extensions.show(this.task, () => {
      this.task.refresh();
    });
  }


  terminateOngoingAttempt(): void {
    this.task.fetchTestAttempts().subscribe((attempts) => {
      if (!attempts || attempts.length === 0) {
        console.debug("No attempts to terminate. You shouldn't be here.");
        return;
      }

      const attempt = attempts.find((a) => !a.terminated);

      if (!attempt) {
        console.warn('No ongoing attempt to terminate');
        console.log(this.task.testAttemptCache.currentValues);
        return;
      }

      this.testAttemptService.terminateAttempt(attempt);

    });
  }

}
