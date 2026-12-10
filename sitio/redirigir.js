// Lleva cualquier dirección vieja (/InroMemos/web/rendicion/?id=…) a la misma
// página en https://inromemos.vercel.app, con su ?id= y todo.
var ruta = location.pathname.replace(/^\/InroMemos(\/web)?/i, "") || "/";
location.replace("https://inromemos.vercel.app" + ruta + location.search + location.hash);
