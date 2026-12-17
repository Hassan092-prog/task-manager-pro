import React from 'react';

/**
 * Shared page for sign-in and registration: the brand, today's date as the headline,
 * one line saying what the page is for, and an optional step indicator.
 */
const AuthLayout = ({ lede, step, children }) => {
  const now = new Date();
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });

  return (
    <div className="auth-container">
      <main className="auth-sheet">
        <p className="auth-brand">
          <span className="brand-mark" aria-hidden="true"><span /></span>
          Task Manager Pro
        </p>
        <h1 className="auth-date">{weekday} {now.getDate()}</h1>
        <p className="auth-lede">{lede}</p>
        {step && (
          <div className="auth-steps">
            {Array.from({ length: step.total }, (_, i) => (
              <span
                key={i}
                aria-hidden="true"
                className={`auth-step${i + 1 < step.current ? ' is-done' : ''}${i + 1 === step.current ? ' is-current' : ''}`}
              />
            ))}
            <span className="auth-steps-text">Step {step.current} of {step.total}</span>
          </div>
        )}
        {children}
      </main>
    </div>
  );
};

export default AuthLayout;
