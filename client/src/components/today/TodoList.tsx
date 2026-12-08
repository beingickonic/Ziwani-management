import { Link } from 'react-router-dom';
import { Button } from '../ui/Button';
import type { Todo } from '../../types/today';

interface TodoListProps {
  todos: Todo[];
  onRecordEggs: (houseCode: string, opener: HTMLElement | null) => void;
}

export function TodoList({ todos, onRecordEggs }: TodoListProps) {
  return (
    <section aria-labelledby="todos-heading">
      <h2 id="todos-heading" className="text-section-title text-ink">
        To do
      </h2>
      {todos.length === 0 ? (
        <p className="mt-3 border-t border-b border-rule py-4 text-body text-muted">
          Nothing pending for today.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-rule border-t border-b border-rule">
          {todos.map((todo) => (
            <li key={todo.id} className="py-3">
              {todo.actionType === 'record-eggs' && todo.houseCode ? (
                <Button
                  variant="text"
                  onClick={(e) => onRecordEggs(todo.houseCode!, e.currentTarget)}
                  className="text-pine hover:text-pine"
                >
                  {todo.label}
                </Button>
              ) : (
                <Link
                  to={todo.to ?? '/today'}
                  className="text-body font-medium text-pine underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pine focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                >
                  {todo.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
