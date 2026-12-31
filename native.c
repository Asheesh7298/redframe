#define _GNU_SOURCE
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <errno.h>
#include <fcntl.h>
#include <png.h>
#include <poll.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

static Display *display;
static Window window;
static Atom close_message;
static XImage *frame;
static int width, height, input = -1, output = -1;
static pid_t renderer = -1;
static unsigned char incoming[65536];
static size_t head, tail;

static void cleanup(void) {
    if (input >= 0) close(input);
    if (output >= 0) close(output);
    if (renderer > 0) {
        kill(renderer, SIGTERM);
        while (waitpid(renderer, NULL, 0) < 0 && errno == EINTR) {}
    }
    if (frame) XDestroyImage(frame);
    if (display) XCloseDisplay(display);
}

int32_t redframe_publish(const char *stage, const char *output) {
    if (renameat2(AT_FDCWD, stage, AT_FDCWD, output, RENAME_NOREPLACE) == 0) return 0;
    return errno;
}

int32_t redframe_start(const char *path) {
    const char *profile = getenv("REDFRAME_PROFILE");
    if (profile) {
        struct stat info;
        if (profile[0] != '/' || lstat(profile, &info) != 0 || !S_ISDIR(info.st_mode) ||
            info.st_uid != geteuid() || (info.st_mode & 0077) != 0) {
            fprintf(stderr, "REDFRAME_PROFILE must be an absolute, private directory owned by you (mode 0700)\n");
            return -1;
        }
    }
    int to_child[2], from_child[2];
    if (pipe2(to_child, O_CLOEXEC) < 0) return -1;
    if (pipe2(from_child, O_CLOEXEC) < 0) {
        close(to_child[0]);
        close(to_child[1]);
        return -1;
    }
    pid_t parent = getpid();
    renderer = fork();
    if (renderer == 0) {
        if (prctl(PR_SET_PDEATHSIG, SIGTERM) < 0 || getppid() != parent) _exit(126);
        int read_end = fcntl(to_child[0], F_DUPFD_CLOEXEC, 5);
        int write_end = fcntl(from_child[1], F_DUPFD_CLOEXEC, 5);
        if (read_end < 0 || write_end < 0 || dup2(read_end, 3) < 0 || dup2(write_end, 4) < 0) _exit(126);
        char *option = NULL;
        if (profile && asprintf(&option, "--user-data-dir=%s", profile) < 0) _exit(126);
        execl(path, path, "--remote-debugging-pipe", "--no-startup-window", option, NULL);
        perror(path);
        _exit(127);
    }
    close(to_child[0]);
    close(from_child[1]);
    input = to_child[1];
    output = from_child[0];
    atexit(cleanup);
    signal(SIGPIPE, SIG_IGN);
    return renderer < 0 ? -1 : 0;
}

static int write_all(const unsigned char *data, size_t length) {
    while (length > 0) {
        ssize_t count = write(input, data, length);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) return -1;
        data += count;
        length -= (size_t)count;
    }
    return 0;
}

int32_t redframe_send(const unsigned char *message, size_t length) {
    return write_all(message, length) < 0 ? -1 : write_all((const unsigned char *)"", 1);
}

int32_t redframe_recv(unsigned char *buffer, size_t capacity) {
    size_t length = 0;
    for (;;) {
        if (head == tail) {
            struct pollfd fd = { .fd = output, .events = POLLIN };
            if (poll(&fd, 1, 5000) <= 0) return -1;
            ssize_t count = read(output, incoming, sizeof incoming);
            if (count <= 0) return -1;
            head = 0;
            tail = (size_t)count;
        }
        unsigned char *end = memchr(incoming + head, 0, tail - head);
        size_t count = end ? (size_t)(end - incoming - head) : tail - head;
        if (count > capacity - length) return -1;
        memcpy(buffer + length, incoming + head, count);
        length += count;
        head += count + (end != NULL);
        if (end) return (int32_t)length;
    }
}

static XErrorHandler previous_error;
static int destroyed;

static int window_error(Display *connection, XErrorEvent *error) {
    // A window can disappear while the renderer is preparing the next frame.
    if (connection == display && error->resourceid == window &&
        (error->error_code == BadWindow || error->error_code == BadDrawable)) {
        destroyed = 1;
        return 0;
    }
    return previous_error(connection, error);
}

int32_t redframe_open(int32_t w, int32_t h) {
    display = XOpenDisplay(NULL);
    if (!display) return -1;
    width = w;
    height = h;
    int screen = DefaultScreen(display);
    window = XCreateSimpleWindow(display, RootWindow(display, screen), 0, 0, w, h, 0, 0, 0);
    XSizeHints limits = { .flags = PMinSize | PMaxSize, .min_width = 240, .max_width = 3840,
                         .min_height = 160, .max_height = 2160 };
    XSetWMNormalHints(display, window, &limits);
    unsigned long pid = (unsigned long)getpid();
    Atom property = XInternAtom(display, "_NET_WM_PID", False);
    Atom cardinal = XInternAtom(display, "CARDINAL", False);
    XChangeProperty(display, window, property, cardinal, 32, PropModeReplace, (unsigned char *)&pid, 1);
    close_message = XInternAtom(display, "WM_DELETE_WINDOW", False);
    XSetWMProtocols(display, window, &close_message, 1);
    previous_error = XSetErrorHandler(window_error);
    XSelectInput(display, window, ExposureMask | ButtonPressMask | ButtonReleaseMask | KeyPressMask | KeyReleaseMask | StructureNotifyMask);
    return 0;
}

void redframe_title(const char *title) {
    Xutf8SetWMProperties(display, window, title, NULL, NULL, 0, NULL, NULL, NULL);
    XFlush(display);
}

static void paint(void) {
    if (frame) {
        XPutImage(display, window, DefaultGC(display, DefaultScreen(display)), frame,
                  0, 0, 0, 0, (unsigned)width, (unsigned)height);
    }
}

static unsigned long color(unsigned char channel, unsigned long mask) {
    if (!mask) return 0;
    unsigned long low = mask & (~mask + 1);
    return ((channel * (mask / low) + 127) / 255) * low;
}

int32_t redframe_frame(const unsigned char *data, size_t length) {
    png_image png = { .version = PNG_IMAGE_VERSION };
    if (!png_image_begin_read_from_memory(&png, data, length)) return -1;
    if (png.width != (unsigned)width || png.height != (unsigned)height) {
        png_image_free(&png);
        return -1;
    }
    if (!frame) {
        int screen = DefaultScreen(display);
        frame = XCreateImage(display, DefaultVisual(display, screen), DefaultDepth(display, screen),
                             ZPixmap, 0, NULL, (unsigned)width, (unsigned)height, 32, 0);
        if (frame) frame->data = calloc((size_t)frame->bytes_per_line, (size_t)height);
        if (!frame || !frame->data) {
            png_image_free(&png);
            return -1;
        }
    }
    // XRGB8888 on little-endian X11 has the same byte layout as libpng's BGRA.
    if (frame->depth == 24 && frame->bits_per_pixel == 32 && frame->byte_order == LSBFirst &&
        frame->red_mask == 0xff0000 && frame->green_mask == 0xff00 && frame->blue_mask == 0xff) {
        png.format = PNG_FORMAT_BGRA;
        if (!png_image_finish_read(&png, NULL, frame->data, frame->bytes_per_line, NULL)) {
            png_image_free(&png);
            return -1;
        }
    } else {
        png.format = PNG_FORMAT_RGB;
        unsigned char *pixels = malloc(PNG_IMAGE_SIZE(png));
        if (!pixels || !png_image_finish_read(&png, NULL, pixels, 0, NULL)) {
            free(pixels);
            png_image_free(&png);
            return -1;
        }
        const unsigned char *pixel = pixels;
        for (int y = 0; y < height; ++y) {
            for (int x = 0; x < width; ++x, pixel += 3) {
                XPutPixel(frame, x, y, color(pixel[0], frame->red_mask) |
                                       color(pixel[1], frame->green_mask) |
                                       color(pixel[2], frame->blue_mask));
            }
        }
        free(pixels);
    }
    png_image_free(&png);
    static int mapped;
    if (!mapped) {
        XMapWindow(display, window);
        mapped = 1;
    }
    paint();
    XSync(display, False);
    return 0;
}

enum InputKind { CLOSE, PRESS, RELEASE, KEY_DOWN, WHEEL, BROWSER_MESSAGE, KEY_UP, RESIZE };

struct Input {
    int32_t x, y, delta, modifiers, key, character;
};

static int virtual_key(KeySym symbol) {
    switch (symbol) {
        case XK_BackSpace: return 8;
        case XK_Tab: case XK_ISO_Left_Tab: return 9;
        case XK_Return: case XK_KP_Enter: return 13;
        case XK_Page_Up: return 33;
        case XK_Page_Down: return 34;
        case XK_End: return 35;
        case XK_Home: return 36;
        case XK_Left: return 37;
        case XK_Up: return 38;
        case XK_Right: return 39;
        case XK_Down: return 40;
        case XK_Delete: return 46;
        default:
            if (symbol >= XK_a && symbol <= XK_z) return (int)(symbol - XK_a + 'A');
            if ((symbol >= XK_0 && symbol <= XK_9) || symbol == XK_space) return (int)symbol;
            return 0;
    }
}

static int key_input(XKeyEvent event, struct Input *input_event) {
    unsigned state = event.state;
    input_event->modifiers = ((state & Mod1Mask) ? 1 : 0) | ((state & ControlMask) ? 2 : 0) |
                             ((state & Mod4Mask) ? 4 : 0) | ((state & ShiftMask) ? 8 : 0);
    input_event->key = virtual_key(XLookupKeysym(&event, 0));
    // Look up the printable key even for Ctrl+letter. The host suppresses text for shortcuts.
    event.state &= ~(ControlMask | Mod1Mask | Mod4Mask);
    char characters[8];
    int count = XLookupString(&event, characters, sizeof characters, NULL, NULL);
    if (count == 1 && characters[0] >= 32 && characters[0] <= 126) input_event->character = characters[0];
    return input_event->key || input_event->character;
}

int32_t redframe_event(struct Input *out) {
    for (;;) {
        // Lazy imports can request files while the desktop is idle.
        if (!XPending(display)) {
            if (destroyed) return CLOSE;
            if (head != tail) return BROWSER_MESSAGE;
            struct pollfd sources[] = {
                { .fd = ConnectionNumber(display), .events = POLLIN },
                { .fd = output, .events = POLLIN },
            };
            if (poll(sources, 2, -1) < 0) {
                if (errno == EINTR) continue;
                return CLOSE;
            }
            if (sources[1].revents) return BROWSER_MESSAGE;
            if (!XPending(display)) continue;
        }
        if (destroyed) return CLOSE;
        XEvent event;
        XNextEvent(display, &event);
        if (event.type == Expose && event.xexpose.count == 0) paint();
        if (event.type == DestroyNotify ||
            (event.type == ClientMessage && (Atom)event.xclient.data.l[0] == close_message)) return CLOSE;
        if (event.type == ConfigureNotify) {
            // Collapse consecutive configurations without moving input across a resize.
            while (XPending(display)) {
                XEvent next;
                XPeekEvent(display, &next);
                if (next.type != ConfigureNotify) break;
                XNextEvent(display, &event);
            }
            int w = event.xconfigure.width, h = event.xconfigure.height;
            if (w > 3840 || h > 2160) {
                XResizeWindow(display, window, w > 3840 ? 3840 : w, h > 2160 ? 2160 : h);
                continue;
            }
            if (w == width && h == height) continue;
            if (frame) XDestroyImage(frame);
            frame = NULL;
            out->x = width = w;
            out->y = height = h;
            return RESIZE;
        }
        if (event.type == KeyPress || event.type == KeyRelease) {
            if (event.type == KeyPress && XLookupKeysym(&event.xkey, 0) == XK_Escape) return CLOSE;
            if (key_input(event.xkey, out)) return event.type == KeyPress ? KEY_DOWN : KEY_UP;
            continue;
        }
        if (event.type != ButtonPress && event.type != ButtonRelease) continue;
        out->x = event.xbutton.x;
        out->y = event.xbutton.y;
        if (event.xbutton.button == Button1) return event.type == ButtonPress ? PRESS : RELEASE;
        if (event.type == ButtonPress && (event.xbutton.button == Button4 || event.xbutton.button == Button5)) {
            out->delta = event.xbutton.button == Button4 ? -48 : 48;
            return WHEEL;
        }
    }
}
