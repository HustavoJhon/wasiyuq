import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "flex h-11 w-full rounded-md border border-input bg-card px-3.5 py-2 text-base transition-shadow duration-200 sm:text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[112px] w-full rounded-md border border-input bg-card px-3.5 py-2.5 text-base leading-relaxed transition-shadow duration-200 sm:text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/30 disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-11 w-full appearance-none text-ellipsis rounded-md border border-input bg-card bg-[url('/chevron.svg')] bg-[length:16px] bg-[position:right_0.75rem_center] bg-no-repeat pl-3.5 pr-9 py-2 text-base transition-shadow duration-200 sm:text-sm focus-visible:outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/30 disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
Select.displayName = "Select";
