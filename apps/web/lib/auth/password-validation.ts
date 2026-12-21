import { ACCOUNT_PASSWORD_RULES } from '../../config/accounts.ts';

// Shared by the interactive form and server validation. Passwords are compared
// exactly; spaces in a passphrase are never trimmed or silently changed.
export function passwordFeedback(password:string,confirmation:string,currentPassword?:string) {
  const {minLength,maxLength}=ACCOUNT_PASSWORD_RULES;
  const lengthValid=password.length>=minLength&&password.length<=maxLength;
  const hasContent=password.trim().length>0;
  const matches=confirmation.length>0&&password===confirmation;
  const currentProvided=currentPassword===undefined||currentPassword.length>0;
  const different=currentPassword===undefined||password!==currentPassword;
  return {lengthValid,hasContent,matches,currentProvided,different,
    valid:lengthValid&&hasContent&&matches&&currentProvided&&different};
}
