import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// The classes are those of styles/design.css; the utilities only cover what it does not have.
const buttonVariants = cva("btn disabled:pointer-events-none disabled:opacity-50", {
  variants: {
    variant: {
      default: "pri",
      destructive: "dan",
      secondary: "",
      outline: "",
      ghost: "quiet",
    },
    size: {
      default: "",
      sm: "",
      lg: "lg",
      icon: "ic",
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
