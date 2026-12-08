import dearpygui.dearpygui as dpg

from app.station import UniversalBallisticStation

if __name__ == "__main__":
    dpg.create_context()
    app = UniversalBallisticStation()
    dpg.create_viewport(title="Windy Calc", width=1300, height=920, min_width=1300, min_height=850, vsync=True)
    dpg.setup_dearpygui()
    dpg.show_viewport()
    
    # Custom render loop to process network queue
    while dpg.is_dearpygui_running():
        app.process_network_queue()
        dpg.render_dearpygui_frame()
        
    dpg.destroy_context()