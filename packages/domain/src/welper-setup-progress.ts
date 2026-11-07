import type { WelperSetupTask } from "./welper-setup-types";

export interface WelperSetupProgress {
  requiredTasks: WelperSetupTask[];
  requiredComplete: boolean;
  allComplete: boolean;
  pendingOptionalTasks: WelperSetupTask[];
  /** Tasks to show in the header action list after required work is done. */
  pendingActionTasks: WelperSetupTask[];
}

export function getWelperSetupProgress(
  setupTasks: WelperSetupTask[],
): WelperSetupProgress {
  const requiredTasks = setupTasks.filter((task) => task.required);
  const requiredComplete = requiredTasks.every((task) => task.completed);
  const allComplete = setupTasks.every((task) => task.completed);
  const pendingOptionalTasks = setupTasks.filter(
    (task) => !task.required && !task.completed,
  );
  const pendingRequiredTasks = requiredTasks.filter((task) => !task.completed);
  const pendingActionTasks = requiredComplete
    ? pendingOptionalTasks
    : pendingRequiredTasks;

  return {
    requiredTasks,
    requiredComplete,
    allComplete,
    pendingOptionalTasks,
    pendingActionTasks,
  };
}
