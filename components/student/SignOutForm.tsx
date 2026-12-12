'use client';

import {useState} from 'react';
import {Button} from '../ui';
import {clearRecallStorage} from './ProfileScope';

type Action = (formData: FormData) => void | Promise<void>;

/**
 * Sign-out form. Clears this browser's study drafts before the server action runs. A guest must
 * confirm first, because leaving a guest profile cannot be resumed from another browser.
 */
export function SignOutForm({action, guest}: {action: Action; guest: boolean}) {
  const [asking, setAsking] = useState(false);

  if (!guest) {
    return (
      <form action={action} onSubmit={() => clearRecallStorage()}>
        <Button type="submit" variant="secondary" size="lg" className="student-cta">
          Sign out
        </Button>
      </form>
    );
  }

  if (!asking) {
    return (
      <Button variant="secondary" size="lg" className="student-cta" onClick={() => setAsking(true)}>
        Leave this guest profile
      </Button>
    );
  }

  return (
    <div className="student-stack">
      <p className="ui-small student-muted">
        Your progress stays saved on Recall, but this browser is the only way back to it. Once you leave, you can’t
        return to it. Download your study history first if you want a copy.
      </p>
      <div className="student-cta-group">
        <form action={action} onSubmit={() => clearRecallStorage()}>
          <Button type="submit" variant="danger-ghost" size="lg" className="student-cta">
            Leave guest profile
          </Button>
        </form>
        <Button variant="secondary" size="lg" className="student-cta" onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
