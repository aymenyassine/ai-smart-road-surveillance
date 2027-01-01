// Preserve Keycloak's password toggle while localizing its accessible labels.
const french = document.documentElement.lang.toLowerCase().startsWith("fr");

document.querySelectorAll("[data-password-toggle]").forEach((button) => {
  const showLabel = french ? "Afficher le mot de passe" : button.dataset.labelShow;
  const hideLabel = french ? "Masquer le mot de passe" : button.dataset.labelHide;
  button.setAttribute("aria-label", showLabel);

  button.addEventListener("click", () => {
    const password = document.getElementById(button.getAttribute("aria-controls"));
    if (!password || (password.type !== "password" && password.type !== "text")) return;
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    const icon = button.firstElementChild;
    if (icon) icon.className = visible ? button.dataset.iconHide : button.dataset.iconShow;
    button.setAttribute("aria-label", visible ? hideLabel : showLabel);
  });
});
