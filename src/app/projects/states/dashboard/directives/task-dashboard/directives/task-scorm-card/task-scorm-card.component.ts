import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { Task, User, UserService, TestAttempt, TestAttemptService } from 'src/app/api/models/doubtfire-model';
import { ScormExtensionModalService } from 'src/app/common/modals/scorm-extension-modal/scorm-extension-modal.service';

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

  hasOpenAttempt(): boolean {
    const attempts = this.task.testAttemptCache.currentValues;
    this.currentAttempt = attempts.find(a => !a.terminated);

    if (!this.currentAttempt) {
      console.debug(`${this.task.definition.name}: false`);
      return false;
    }

    console.debug(`${this.task.definition.name}: true`);
    return true;
  }


  launchScormPlayer(): void {
    const attempts = this.task.testAttemptCache?.currentValues ?? [];
    if (attempts.length > 0) {
      console.debug(`Attempts: ${attempts.values()}`);
    }

    console.debug(`Launching numbas attempt for task: ${this.task.definition.name} (${attempts.length})`);
    this.task.launchScormPlayer();
    console.debug(`After launching: ${this.task.testAttemptCache?.currentValues}`);
  }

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

      this.task.fetchTestAttempts().subscribe(() => {
        this.getAttemptsLeft();
        if (this.task.latestCompletedTestAttempt) this.isPassed = this.task.scormPassed;
        this.hasOpenAttempt();
      });
    });
  }

}
