const DRAG_TYPE = 'application/x-central-task';

/** Starts dragging a task, carrying its id. */
export function dragTask({ event, id }: { event: React.DragEvent; id: string }): void {
    event.dataTransfer.setData(DRAG_TYPE, id);
    event.dataTransfer.effectAllowed = 'move';
}

/** True while what is being dragged is one of our tasks, rather than a file or a link. */
export function isTaskDrag(event: React.DragEvent): boolean {
    return event.dataTransfer.types.includes(DRAG_TYPE);
}

/** The id of the dropped task. Browsers only reveal it on the drop itself. */
export function droppedTaskId(event: React.DragEvent): string {
    return event.dataTransfer.getData(DRAG_TYPE);
}
