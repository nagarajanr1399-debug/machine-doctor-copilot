import React from "react";
import { motion, useReducedMotion } from "motion/react";

interface TabStageProps {
  children: React.ReactNode;
  className?: string;
}

export const TabStage: React.FC<TabStageProps> = ({ children, className = "" }) => {
  const prefersReducedMotion = Boolean(useReducedMotion());

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
