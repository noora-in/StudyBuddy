import { useEffect, useState } from "react";
import { getDisplayName, getInitials } from "../utils/user.js";

const sizes = {
  sm: "size-9 text-xs",
  md: "size-10 text-sm",
  lg: "size-24 text-2xl",
};

export default function ProfileAvatar({
  user,
  profile,
  src,
  size = "md",
  className = "",
}) {
  const imageUrl = src === undefined ? profile?.avatar_url : src;
  const [failedUrl, setFailedUrl] = useState("");
  const displayName = getDisplayName(user, profile);
  const classes = `grid shrink-0 place-items-center overflow-hidden rounded-full bg-violet-100 font-semibold text-violet-700 ${sizes[size]} ${className}`;

  useEffect(() => {
    setFailedUrl("");
  }, [imageUrl]);

  if (imageUrl && failedUrl !== imageUrl) {
    return (
      <img
        src={imageUrl}
        alt=""
        className={`${classes} object-cover`}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(imageUrl)}
      />
    );
  }

  return (
    <span aria-label={`${displayName} initials`} className={classes}>
      {getInitials(user, profile)}
    </span>
  );
}
