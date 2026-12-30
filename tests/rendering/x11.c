// X11 adapter for the TypeScript test. Input and readback use one monotonic clock.
#define _POSIX_C_SOURCE 200809L
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static double now_ms(void) {
    struct timespec time;
    clock_gettime(CLOCK_MONOTONIC, &time);
    return time.tv_sec * 1000.0 + time.tv_nsec / 1000000.0;
}

static void send_input(Display *display, Window window, char key) {
    XEvent event = {0};
    if (key == '+' || key == '-') {
        event.xbutton = (XButtonEvent){
            .type = ButtonPress, .display = display, .window = window,
            .button = key == '+' ? Button5 : Button4, .x = 300, .y = 350,
            .same_screen = True
        };
        XSendEvent(display, window, False, ButtonPressMask, &event);
        event.type = ButtonRelease;
        XSendEvent(display, window, False, ButtonReleaseMask, &event);
    } else {
        event.xkey = (XKeyEvent){
            .type = KeyPress, .display = display, .window = window,
            .keycode = XKeysymToKeycode(display, key), .same_screen = True
        };
        XSendEvent(display, window, False, KeyPressMask, &event);
        event.type = KeyRelease;
        XSendEvent(display, window, False, KeyReleaseMask, &event);
    }
    XFlush(display);
}

int main(int argc, char **argv) {
    if (argc != 4) return 2;
    Display *display = XOpenDisplay(NULL);
    if (!display) return 1;
    Window window = strtoul(argv[1], NULL, 0);
    int rate = atoi(argv[2]);
    const char *keys = argv[3];
    if (!window || rate < 1 || rate > 1000 || !*keys) return 2;

    // Sample the input counter and the first visible row in a single request.
    unsigned long last_counter = ~0UL, last_row = ~0UL;
    size_t sent = 0;
    double start = now_ms(), next = start + 50;
    do {
        double before = now_ms();
        if (keys[sent] && before >= next) {
            send_input(display, window, keys[sent]);
            printf("send %.3f %zu\n", before - start, ++sent);
            next = start + 50 + sent * 1000.0 / rate;
        }
        XImage *image = XGetImage(display, window, 24, 32, 1, 57, AllPlanes, ZPixmap);
        if (!image || image->red_mask != 0xff0000 || image->green_mask != 0xff00 ||
            image->blue_mask != 0xff) {
            fputs("Use a 24-bit RGB X11 display\n", stderr);
            return 1;
        }
        unsigned long counter = XGetPixel(image, 0, 0);
        unsigned long row = XGetPixel(image, 0, 56);
        XDestroyImage(image);
        if (counter != last_counter || row != last_row) {
            printf("frame %.3f %lu %lu\n", now_ms() - start, counter, row);
            last_counter = counter;
            last_row = row;
        }
        nanosleep(&(struct timespec){ .tv_nsec = 1000000 }, NULL);
    } while (keys[sent] || now_ms() < next + 1000);
    XCloseDisplay(display);
    return 0;
}
